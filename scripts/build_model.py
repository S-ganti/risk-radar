#!/usr/bin/env python3
"""
Build data/model.json: everything the site shows, computed in one pass.

    python scripts/build_model.py            fetch prices and compute
    python scripts/build_model.py --cache F  reuse (or create) a local fetch file

Standard library only. If too many feeds fail, the script stops without writing,
so yesterday's file stays up with yesterday's date on it. A visible old date is
better than a fresh date on missing data.
"""
import argparse
import bisect
import io
import json
import math
import os
import re
import sys
import time
import urllib.request
import zipfile
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from urllib.parse import quote

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
from engine import budget, fhs, garch, regress, stats  # noqa: E402
from engine.markets import FX, INDEX, INDIA, MARKETS, RATES, WPI_PAGE   # noqa: E402

DATA = os.path.join(ROOT, "data")
UA = {"User-Agent": "Mozilla/5.0 (compatible; price-fetch/1.0)"}
FY0, FY1, FY = "2025-04", "2026-03", "FY26"
PLAIN = {"jet": "Jet fuel", "diesel": "Diesel", "crude": "Crude oil", "dubai": "Dubai crude", "natgas": "Natural gas", "lng": "LNG", "phenol": "Phenol and acetone", "pulp": "Pulp and paper",
         "copra": "Coconut oil", "sulphur": "Sulphur", "apmgas": "Domestic gas (APM)", "bauxite": "Bauxite"}
MIN_DAYS = 1200           # shortest daily history the engine accepts, about five years
MAX_STALE = 0.20          # reject a daily feed unchanged on more than 20% of recent days
STALE_OK = {"HRC=F"}      # thin but real; graded C for that reason
CR = 1e7
MIN_COVER = 0.5         # below this share of priced flows, no rupee figure is given

EPISODES = [
    ("covid", "Covid crash", "2020-02-19", "2020-04-21", "Demand vanished. Oil fell by two thirds while gold held."),
    ("energy21", "Energy squeeze", "2021-08-20", "2021-10-05", "Gas and coal shortages hit Europe, China and India together."),
    ("ukraine", "Ukraine invasion", "2022-02-18", "2022-03-08", "Oil, gas, wheat, palm oil and metals jumped inside three weeks."),
    ("cocoa24", "Cocoa squeeze", "2023-10-02", "2024-04-19", "West African crop failure. Almost nothing else moved."),
    ("gulf26", "Gulf oil shock", None, None, "The largest three-month rise in oil in rupees since 2022."),
    ("rupee26", "Rupee slide", None, None, "The largest six-month fall in the rupee in the sample."),
]


# ------------------------------------------------------------------ fetching --
def get(url, timeout=25, tries=3):
    err = None
    for k in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001
            err = e
            time.sleep(0.7 * (k + 1))
    print(f"  ! {url[:90]}  {err}", file=sys.stderr)
    return None


def yahoo(sym, span="range=10y", host="query1"):
    b = get(f"https://{host}.finance.yahoo.com/v8/finance/chart/{quote(sym, safe='')}?{span}&interval=1d")
    try:
        r = json.loads(b)["chart"]["result"][0]
        q = r["indicators"]
        close = q["quote"][0]["close"]
        if sym.endswith(".NS") and q.get("adjclose"):
            close = q["adjclose"][0]["adjclose"]
        off = r["meta"].get("gmtoffset", 0)
        out = {}
        for t, c in zip(r["timestamp"], close):
            if c and c > 0:
                out[datetime.fromtimestamp(t + off, timezone.utc).date().isoformat()] = c
        return sorted(out.items())
    except Exception:  # noqa: BLE001
        return []


def ask_again(sym, rows):
    """Yahoo sometimes cuts ten years to one day (ICE cocoa, every night from 24 Dec 2026).

    Ask its other server by date, then in two halves. The log says which ask worked.
    """
    now, year = int(time.time()), 31557600
    for cuts in ([now - 10 * year, now], [now - 10 * year, now - 5 * year, now]):
        got = dict(rows)
        for a, b in zip(cuts, cuts[1:]):
            got.update(yahoo(sym, f"period1={a}&period2={b}", "query2"))
        print(f"  ! {sym}: {len(rows)} days at first, {len(got)} when asked again in {len(cuts) - 1} part(s)", file=sys.stderr)
        if len(got) >= MIN_DAYS:
            return sorted(got.items())
    return rows


def fred(ids):
    b = get("https://fred.stlouisfed.org/graph/fredgraph.csv?cosd=2016-06-01&id=" + ",".join(ids), timeout=50)
    if not b:
        return {}
    lines = b.decode().strip().splitlines()
    head = lines[0].split(",")[1:]
    out = {h: [] for h in head}
    for ln in lines[1:]:
        d, *vals = ln.split(",")
        for h, v in zip(head, vals):
            if v not in ("", "."):
                out[h].append((d, float(v)))
    return out


def wpi():
    """Every item of India's Wholesale Price Index, 2022-23 base: {code: {month: level}}."""
    page = get(WPI_PAGE)
    m = re.search(rb'indx_download_2223/wpi_monthly_index_\d+\.xlsx', page or b"")
    b = get("https://eaindustry.nic.in/" + m.group(0).decode(), timeout=50) if m else None
    if not b:
        return {}
    z = zipfile.ZipFile(io.BytesIO(b))
    plain = lambda t: re.sub("<[^>]+>", "", t)                                       # noqa: E731
    text = [plain(x) for x in re.findall(r"<si>(.*?)</si>", z.read("xl/sharedStrings.xml").decode(), re.S)]
    table = []
    for r in re.findall(r"<row [^>]*>(.*?)</row>", z.read("xl/worksheets/sheet1.xml").decode(), re.S):
        cells = []
        for attr, body in re.findall(r"<c ([^>]*?)(?:/>|>(.*?)</c>)", r, re.S):
            v = re.search(r"<v>(.*?)</v>", body or "")
            v = v.group(1) if v else ""
            cells.append(text[int(v)].strip() if 't="s"' in attr and v else v)
        table.append(cells)
    mon = [datetime.strptime(h, "%b-%y").strftime("%Y-%m") for h in table[0][4:]]
    return {r[2]: {k: float(v) for k, v in zip(mon, r[4:]) if v} for r in table[1:] if len(r) > 6}


def wpi_or_saved(live):
    """Indian government sites sometimes refuse foreign servers, and the nightly job runs on one.

    Keep the items we use from the last good download. The index is monthly, so a copy a few
    weeks old is still current; the page prints the month it runs to and warns when it is late.
    """
    used, path = sorted({k for codes, *_ in INDIA.values() for k in codes}), os.path.join(DATA, "wpi_2023.json")
    if sum(k in live for k in used) >= .9 * len(used):
        with open(path, "w", encoding="utf-8", newline="\n") as f:
            json.dump({"source": WPI_PAGE, "saved": date.today().isoformat(), "items": {k: live[k] for k in used if k in live}}, f, separators=(",", ":"))
        return live
    if os.path.exists(path):
        kept = json.load(open(path, encoding="utf-8"))
        print(f"  ! Indian price index not reachable, using the copy saved on {kept['saved']}", file=sys.stderr)
        return kept["items"]
    return live


def income(sym):
    types = "annualOperatingRevenue,annualNormalizedEBITDA,annualCostOfRevenue"
    b = get(f"https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/{quote(sym, safe='')}"
            f"?symbol={quote(sym, safe='')}&type={types}&period1=1600000000&period2={int(time.time())}")
    out = {}
    try:
        for x in json.loads(b)["timeseries"]["result"]:
            t = x["meta"]["type"][0]
            for y in x.get(t) or []:
                if y:
                    out.setdefault(y["asOfDate"], {})[t[6:]] = round(y["reportedValue"]["raw"] / CR)
    except Exception:  # noqa: BLE001
        pass
    return out


def fetch_all(universe):
    t = time.time()
    daily = sorted({m["s"] for m in MARKETS.values() if m["p"] == "y"} | set(FX.values()) | {INDEX})
    tick = [c["ticker"] for c in universe]
    monthly = sorted({m["s"] for m in MARKETS.values() if m["p"] == "f"} | {RATES["inr3m"]})
    with ThreadPoolExecutor(8) as ex:
        fd = {s: ex.submit(yahoo, s) for s in daily}
        fe = {s: ex.submit(yahoo, s, "range=5y") for s in tick}
        fi = {s: ex.submit(income, s) for s in tick}
        # FRED zips the reply when frequencies are mixed, so the one daily rate goes alone
        chunks = [[RATES["usd3m"]]] + [monthly[i:i + 8] for i in range(0, len(monthly), 8)]
        ff = [ex.submit(fred, c) for c in chunks]
        fw = ex.submit(wpi)
        raw = {"fetched": datetime.now(timezone.utc).isoformat(timespec="seconds"),
               "daily": {k: v.result() for k, v in fd.items()},
               "equity": {k: v.result() for k, v in fe.items()},
               "income": {k: v.result() for k, v in fi.items()}, "monthly": {}, "wpi": fw.result()}
        for f in ff:
            raw["monthly"].update(f.result())
    for s, rows in raw["daily"].items():
        if len(rows) < MIN_DAYS:
            raw["daily"][s] = ask_again(s, rows)
    print(f"fetched in {time.time() - t:.0f}s")
    return raw


# ------------------------------------------------------------------- helpers --
def month_avg(rows):
    acc = {}
    for d, v in rows:
        acc.setdefault(d[:7], []).append(v)
    return {m: sum(v) / len(v) for m, v in acc.items()}


def at(rows, day):
    """Last value on or before a date."""
    i = bisect.bisect_right([r[0] for r in rows], day) - 1
    return rows[i][1] if i >= 0 else None


def sig(x, n=4):
    return None if x is None else float(f"{x:.{n}g}")


def unpriced(c, contracts):
    """No price to test with is not the same as no contract. Say 'none' only when nothing is listed."""
    listed = [contracts["instruments"][i][0] for i in contracts["candidates"].get(c, []) if i in contracts["instruments"]]
    name = contracts["untested"].get(c) or (listed[0] if listed else None)
    return {"name": name, "how": "untested", "status": "untested"} if name else {"status": "none"}


def year_backtest(args):
    """For every past month: the range this method would have given, and what happened next.

    Uses only data available on that month. Rows are (month, outcome, low edge, high edge) in logs.
    """
    c, r = args
    out = []
    for t in range(48, len(r) - 11):
        past = r[:t]
        mu = sum(past) / t
        past = [x - mu for x in past]
        recent = math.sqrt(sum(x * x for x in past[-12:]) / 12)
        ratio = budget.vol_ratio(recent, math.sqrt(sum(x * x for x in past) / t))
        u = sorted(budget.uplift(past, budget.scale(ratio, 3), budget.draw_index(t, 400)))
        cum = tot = 0.0
        for x in r[t:t + 12]:
            cum += x
            tot += math.exp(cum)
        out.append((t, math.log(tot / 12), math.log(1 + budget.quantile(u, .05)), math.log(1 + budget.quantile(u, .95))))
    return c, out


def daily_stats(args):
    sym, rows = args
    r = [math.log(rows[i][1] / rows[i - 1][1]) for i in range(1, len(rows))]
    path, nxt = fhs.ewma_path(r)
    g = garch.fit(r[-1500:])
    hl = (g or {}).get("half_life_periods") or 63
    long_run = math.sqrt(sum(x * x for x in r) / len(r))
    return sym, {"vol": nxt * 252 ** .5, "pct": stats.percentile_rank(path, nxt),
                 "ratio": budget.vol_ratio(nxt, long_run), "half_life": min(12, max(1, hl / 21)),
                 "bt95": fhs.compare(r, .95), "bt99": fhs.compare(r, .99),
                 "var99": fhs.var_today(r, .99)}


# ------------------------------------------------------------------- compute --
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache")
    a = ap.parse_args()
    load = lambda f: json.load(open(os.path.join(DATA, f), encoding="utf-8"))  # noqa: E731
    uni = load("universe.json")
    companies, spot = uni["companies"], uni["_meta"]["spot_checks"]
    sheet = {c["id"]: c for c in load("commodities.json")["commodities"].values()}
    fix, contracts, verified = load("corrections.json"), load("contracts.json"), load("financials.json")
    fixes = {c["id"]: c for c in fix["corrections"]}
    names = {c: PLAIN.get(c) or re.sub(r" ([A-Z])(?=[a-z])", lambda x: " " + x[1].lower(), s["n"]) for c, s in sheet.items()}
    names.update(coaldom="Domestic coal", coal="Imported coal", plastics="Polymers", api="Drug ingredients (API)", steel="Steel")

    if a.cache and os.path.exists(a.cache):
        raw = json.load(open(a.cache))
    else:
        raw = fetch_all(companies)
        if a.cache:
            json.dump(raw, open(a.cache, "w"))

    raw["wpi"] = wpi_or_saved(raw["wpi"])

    # 1. quality gate -----------------------------------------------------------
    rejected, daily = [], {}
    for s, rows in raw["daily"].items():
        if len(rows) < MIN_DAYS:
            rejected.append({"feed": s, "why": f"only {len(rows)} days returned"})
            continue
        tail = rows[-750:]
        flat = sum(1 for i in range(1, len(tail)) if tail[i][1] == tail[i - 1][1]) / len(tail)
        age = (date.today() - date.fromisoformat(rows[-1][0])).days
        if age > 10 and not a.cache:
            rejected.append({"feed": s, "why": f"last price is {age} days old"})
        elif flat > MAX_STALE and s not in STALE_OK:
            rejected.append({"feed": s, "why": f"unchanged on {flat:.0%} of recent days"})
        else:
            daily[s] = [(d, v) for d, v in rows]
    monthly = {s: [(d[:7], v) for d, v in rows] for s, rows in raw["monthly"].items() if len(rows) > 60}
    world = {c: m for c, m in MARKETS.items() if m["s"] in (daily if m["p"] == "y" else monthly)}
    if FX["USD"] not in daily or FX["EUR"] not in daily or len(world) < 0.8 * len(MARKETS) or sum(k in raw["wpi"] for codes, *_ in INDIA.values() for k in codes) < 40:
        print(f"STOP: {len(world)}/{len(MARKETS)} world markets, {len(raw['wpi'])} index items. Keeping the previous model.json.", file=sys.stderr)
        return 1

    # 2. two monthly rupee series per commodity: the price paid, and the contract --
    fxd = daily[FX["USD"]]
    fxm = {c: month_avg(daily[s]) for c, s in FX.items()}
    fxnow = {c: daily[s][-1][1] for c, s in FX.items()}
    nat = {c: (month_avg(daily[m["s"]]) if m["p"] == "y" else dict(monthly[m["s"]])) for c, m in world.items()}
    W = {c: {k: v * fxm[world[c].get("ccy", "USD")][k] for k, v in nat[c].items() if k in fxm["USD"]} for c in world}

    old = load("wpi_2012.json")["items"]
    paid, src = {}, {}
    for c, (codes, olds, grade, label) in INDIA.items():
        cols = [raw["wpi"][k] for k in codes if k in raw["wpi"]]
        if len(cols) != len(codes):
            rejected.append({"feed": f"WPI {label}", "why": "item missing from this month's file"})
            continue
        new = {m: sum(x[m] for x in cols) / len(cols) for m in cols[0] if all(m in x for x in cols)}
        h = {m: sum(old[o][m] for o in olds) / len(olds) for m in old[olds[0]] if all(m in old[o] for o in olds)}
        over = sorted(set(new) & set(h))[:12]
        k = sum(new[m] for m in over) / sum(h[m] for m in over)      # chain on the first shared year
        paid[c] = {**{m: v * k for m, v in h.items() if m < over[0]}, **new}
        src[c] = {"kind": "india", "grade": grade, "src": f"Wholesale Price Index: {label}"}
    for c, m in world.items():
        if c not in paid and m["g"] != "C":
            paid[c] = W[c]
            src[c] = {"kind": "world", "grade": m["g"], "src": m["n"]}

    this_month = date.today().isoformat()[:7]
    end_m = min(max(v) for v in paid.values())
    months = sorted(m for m in set.intersection(*[set(v) for v in paid.values()], *[set(v) for v in W.values()]) if m < this_month and m <= end_m)
    ln = lambda d: [math.log(d[months[i]] / d[months[i - 1]]) for i in range(1, len(months))]  # noqa: E731
    dm = lambda x: [v - sum(x) / len(x) for v in x]                                            # noqa: E731
    INSTR = [c for c in contracts["instruments"] if c in world]
    Rp, Rw = {c: dm(ln(v)) for c, v in paid.items()}, {c: dm(ln(W[c])) for c in INSTR}
    idx = budget.draw_index(len(months) - 1)

    # 3. back-tests, one process per market -----------------------------------------
    used = {c for u in companies for c in list(u["inputs"]) + list(u["sells"])}
    jobs = [(c, ln(paid[c])) for c in paid if c in used]
    with ProcessPoolExecutor(min(8, os.cpu_count() or 2)) as ex:
        dst = dict(ex.map(daily_stats, list(daily.items())))
        ybt = dict(ex.map(year_backtest, jobs))

    # The raw range is too narrow. Learn by how much on the earlier half of the test months,
    # check that rule on the later half, which it has not seen, then publish a rule from both.
    tests_y = [x for v in ybt.values() for x in v]
    mid = sorted(x[0] for x in tests_y)[len(tests_y) // 2]
    early, late = [x[1:] for x in tests_y if x[0] < mid], [x[1:] for x in tests_y if x[0] >= mid]
    every, plain = early + late, (1.0, 0.0)
    k0, rule = budget.fit_stretch(early), tuple(sig(v, 4) for v in budget.fit_stretch(every))
    done, flat = budget.score(every, rule), (budget.quantile(sorted(budget._need(*x) for x in early), .9), 0.0)
    year_check = {"n": len(every), "raw": sig(budget.score(every, plain)[0], 3), "late_raw": sig(budget.score(late, plain)[0], 3), "late_fixed": sig(budget.score(late, k0)[0], 3),
                  "loss_raw": sig(budget.score(late, plain)[3], 3), "loss_flat": sig(budget.score(late, flat)[3], 3), "loss_fixed": sig(budget.score(late, k0)[3], 3), "rule": rule,
                  "above": sig(done[1], 3), "below": sig(done[2], 3), "from": months[49], "split": months[mid + 1], "to": months[-12]}

    def state(series, sym=None):
        """Today's volatility against normal, how fast it fades, annual vol, and its percentile."""
        if sym in dst:
            d = dst[sym]
            return d["ratio"], d["half_life"], d["vol"], d["pct"]
        r = ln(series)
        roll = [math.sqrt(sum(x * x for x in r[i - 12:i]) / 12) for i in range(12, len(r) + 1)]
        return budget.vol_ratio(roll[-1], math.sqrt(sum(x * x for x in r) / len(r))), 3, roll[-1] * 12 ** .5, stats.percentile_rank(roll, roll[-1])

    # 4. markets --------------------------------------------------------------------
    fy = [m for m in months if FY0 <= m <= FY1]
    U, mk, scales = {}, {}, {}
    for c in sorted(set(paid) | set(world)):
        o = {"n": names.get(c, c)}
        if c in world:
            m = world[c]
            rows, ccy = (daily if m["p"] == "y" else monthly)[m["s"]], m.get("ccy", "USD")
            now, asof, base = rows[-1][1], rows[-1][0], sum(W[c][x] for x in fy) / len(fy)
            back = {}
            for lab, days in (("1m", 30), ("3m", 91), ("12m", 365)):
                d0 = (date.fromisoformat(asof if len(asof) > 7 else asof + "-28") - timedelta(days=days)).isoformat()
                p0, f0 = at(rows, d0 if m["p"] == "y" else d0[:7]), at(daily[FX[ccy]], d0)
                back[lab] = sig(now * fxnow[ccy] / (p0 * f0) - 1) if p0 and f0 else None
            o["world"] = {"src": m["n"], "grade": m["g"], "unit": m["u"], "ccy": ccy, "k": sig(m["k"], 7), "asof": asof, "native": sig(now, 5),
                          "inr": sig(now * fxnow[ccy] * m["k"], 5), "vs_fy": sig(now * fxnow[ccy] / base - 1),
                          "vs_fy_price": sig(now / (sum(nat[c][x] for x in fy) / len(fy)) - 1), "chg": back}
        if c in paid:
            o.update(src[c])
            sym = world[c]["s"] if o["kind"] == "world" and world[c]["p"] == "y" else None
            ratio, hl, vol, pct = state(paid[c], sym)
            sc = budget.scale(ratio, hl)
            k = sig(budget.stretch(rule, budget.width(Rp[c], sc, idx)), 4)
            U[c] = budget.uplift(Rp[c], sc, idx, widen=k)
            if o["kind"] == "world":
                w = o["world"]
                o.update(asof=w["asof"], vs_fy=w["vs_fy"], chg=w["chg"])
            else:
                ms = sorted(paid[c])
                last = paid[c][ms[-1]]
                o.update(asof=ms[-1], vs_fy=sig(last / (sum(paid[c][x] for x in fy) / len(fy)) - 1),
                         chg={k: sig(last / paid[c][ms[-1 - n]] - 1) for k, n in (("1m", 1), ("3m", 3), ("12m", 12))})
            o.update(vol=sig(vol, 3), vol_pct=pct, ratio=sig(ratio, 5), hl=sig(hl, 5),
                     year={k: sig(v) for k, v in budget.summarise(U[c]).items()}, fan=budget.fan(Rp[c], sc, idx, widen=k), k=k)
        mk[c] = o
    for c in INSTR:
        ratio, hl, _, _ = state(W[c], world[c]["s"] if world[c]["p"] == "y" else None)
        scales[c] = [sig(ratio, 5), sig(hl, 5), sig(budget.stretch(rule, budget.width(Rw[c], budget.scale(ratio, hl), idx)), 4)]

    # 5. history for the charts --------------------------------------------------------
    end = date.fromisoformat(fxd[-1][0])
    weeks = [(end - timedelta(days=7 * i)).isoformat() for i in range(500, -1, -1)]
    hist = {"end": weeks[-1], "n": len(weeks), "usd": [sig(at(fxd, w), 4) for w in weeks],
            "eur": [sig(at(daily[FX["EUR"]], w), 4) for w in weeks], "px": {}, "im0": "2017-01", "india": {}}
    first = {}
    for c, m in world.items():
        if m["s"] in first:
            hist["px"][c] = first[m["s"]]
            continue
        rows, first[m["s"]] = (daily if m["p"] == "y" else monthly)[m["s"]], c
        ds, v = [r[0] for r in rows], []
        for w in weeks:
            i = bisect.bisect_right(ds, w if m["p"] == "y" else w[:7]) - 1
            v.append(sig(rows[i][1], 4) if i >= 0 else None)
        hist["px"][c] = v
    for c in paid:
        if src[c]["kind"] == "india":
            hist["india"][c] = [sig(paid[c][m], 4) for m in sorted(paid[c]) if m >= hist["im0"]]

    # 6. hedge fits: rupee price paid against rupee contract price ----
    # Indian prices often follow by a month (oil companies reset jet fuel monthly), so the
    # contract is tried unlagged and one month earlier; the choice is made on training data only.
    # Scored on six-month moves: the Indian index is a survey, and its month-to-month noise
    # would be mistaken for basis risk. The three-month score is published beside it.
    mv = lambda d, h, L=0: [math.log(d[months[i - L]] / d[months[i - h - L]]) for i in range(h + 1, len(months))]    # noqa: E731
    Qw = {(i, h, L): mv(W[i], h, L) for i in INSTR for h in (3, 6) for L in (0, 1)}
    var = lambda x: sum((k - sum(x) / len(x)) ** 2 for k in x)                                   # noqa: E731
    fits = {}
    for c in paid:
        e, fits[c] = {h: mv(paid[c], h) for h in (3, 6)}, {}
        for i in INSTR:
            if src[c]["kind"] == "world" and world[i]["s"] == world[c]["s"]:
                fits[c][i] = "same"        # one series standing for both: nothing to measure
                continue
            r = {(h, L): regress.hedge_fit(e[h], Qw[i, h, L]) for h in (3, 6) for L in (0, 1)}
            lag = int(src[c]["kind"] == "india" and r[6, 1]["fit"] > r[6, 0]["fit"])
            f = r[6, lag]
            fits[c][i] = [sig(f["ratio"], 3), sig(f["oos"], 3), lag, sig(f["fit"], 3), sig(r[3, lag]["oos"], 3)]
    fx_only = {i: sig(1 - var([x - y for x, y in zip(Qw[i, 6, 0], mv(nat[i], 6))]) / var(Qw[i, 6, 0]), 3) for i in INSTR}

    # Does a hedge work? Contract chosen on training data, judged on the rest.
    WORKS, PARTLY = .60, .25
    hedge = {}
    for c in set(names) | set(paid):
        cand = [i for i in contracts["candidates"].get(c, []) if i in INSTR]
        best = None
        for i in cand:
            place, f = contracts["instruments"][i][1], (fits.get(c) or {}).get(i)
            if f is None:
                continue
            fit = 1.0 if f == "same" else f[3]
            score = fit + (.05 if place == "onshore" else 0)       # small preference for a rupee contract
            if best is None or score > best[0]:
                best = (score, i, place, f)
        if best:
            _, i, place, f = best
            o = {"i": i, "name": contracts["instruments"][i][0], "place": place}
            o.update({"how": "index", "ratio": 1, "status": "works"} if f == "same" else
                     {"how": "measured", "ratio": f[0], "oos": f[1], "lag": f[2], "oos3": f[4],
                      "status": "works" if f[1] >= WORKS else "partly" if f[1] >= PARTLY else "barely"})
        else:
            o = unpriced(c, contracts)
        if best and c in contracts["links"]:
            o["link"] = contracts["links"][c]
        hedge[c] = o
    unlinked = [c for c, o in hedge.items() if o.get("how") == "measured" and not o.get("link")]
    if unlinked:
        sys.exit(f"no economic link written down for {unlinked}; add one to data/contracts.json or drop the pair")

    # 7. stress replays: what really happened, every market over the same days -------------
    def worst(series, days):
        best = (0, None, None)
        for i in range(len(series) - days):
            if series[i][0] >= "2023-01-01":
                x = series[i + days][1] / series[i][1] - 1
                if x > best[0]:
                    best = (x, series[i][0], series[i + days][0])
        return best
    oil = [(d, v * at(fxd, d)) for d, v in daily[MARKETS["crude"]["s"]] if at(fxd, d)]
    auto = {"gulf26": worst(oil, 63), "rupee26": worst(fxd, 126)}
    eps = []
    for eid, name, d0, d1, why in EPISODES:
        if d0 is None:
            _, d0, d1 = auto[eid]
        mv = {}
        for c in paid:
            if src[c]["kind"] == "world" and world[c]["p"] == "y":
                rows, fr = daily[world[c]["s"]], daily[FX[world[c].get("ccy", "USD")]]
                p0, p1 = at(rows, d0), at(rows, d1)
                p0, p1 = (p0 * at(fr, d0), p1 * at(fr, d1)) if p0 and p1 else (None, None)
            else:
                ms = sorted(paid[c])       # monthly index: before the window, and the peak reading up to a month after it
                p0 = paid[c].get(d0[:7])
                nxt = [m for m in ms if m > d1[:7]][:1]
                p1 = paid[c].get(nxt[0]) if nxt else paid[c].get(d1[:7])
            if p0 and p1:
                mv[c] = sig(p1 / p0 - 1, 3)
        eps.append({"id": eid, "name": name, "from": d0, "to": d1, "why": why, "fx": sig(at(fxd, d1) / at(fxd, d0) - 1, 3), "moves": mv})

    # 8. companies ---------------------------------------------------------------------
    CLASS = {4: "onshore", 3: "offshore", 2: "proxy", 1: "otc", 0: "none"}

    def cls(c):
        return CLASS[(sheet[c].get("ind") or {}).get("hedge", 0)] if c in sheet else "none"

    nifty = daily.get(INDEX, [])
    fridays = [end - timedelta(days=(end.weekday() - 4) % 7 + 7 * i) for i in range(262, -1, -1)]
    com, tests, fin_check, gap = [], [], [], {}
    for u in companies:
        inc = raw["income"].get(u["ticker"]) or {}
        yr = max((d for d in inc if {"OperatingRevenue", "NormalizedEBITDA"} <= set(inc[d])), default=None)
        o = {k: u[k] for k in ("id", "name", "group", "sector", "ticker", "reach", "reach_why", "basis")}
        hand = verified.get(u["id"]) or {}
        if yr:
            rev, eb = inc[yr]["OperatingRevenue"], inc[yr]["NormalizedEBITDA"]
            o.update(rev=rev, ebitda=eb, fy_end=yr, fin_src="Yahoo Finance, annual accounts")
            if hand.get("ebitda_cr"):
                fin_check.append({"id": u["id"], "auto": eb, "filing": hand["ebitda_cr"], "gap": sig(eb / hand["ebitda_cr"] - 1, 3)})
        elif hand.get("ebitda_cr"):
            rev, eb = hand["rev_cr"], hand["ebitda_cr"]
            o.update(rev=rev, ebitda=eb, fy_end="2026-03-31", fin_src=hand["src"])
        else:
            o.update(rev=None, ebitda=None, no_rupee="No annual accounts found.", inputs=[], outputs=[])
            com.append(o)
            continue
        prev = sorted(d for d in inc if "NormalizedEBITDA" in inc[d] and (not yr or d < yr))
        if prev and eb < .4 * inc[prev[-1]]["NormalizedEBITDA"]:
            o["eb_flag"] = (f"Reported EBITDA fell from {inc[prev[-1]]['NormalizedEBITDA']:,} to {eb:,} crore in one year. "
                            "Check for one-off charges before using it as a yardstick.")
        cost = rev - eb
        o["cost"] = cost
        o["inputs"] = sorted(({"c": c, "share": w, "spend": round(w * cost), "hedge": hedge[c]["status"], "priced": c in paid}
                              for c, w in u["inputs"].items()), key=lambda x: -x["spend"])
        o["outputs"] = [{"c": c, "share": w, "sales": round(w * rev), "priced": c in paid} for c, w in u["sells"].items()]
        tot = o["spend"] = sum(i["spend"] for i in o["inputs"])
        pr, outs = [i for i in o["inputs"] if i["priced"]], [x for x in o["outputs"] if x["priced"]]
        o["by_hedge"] = {k: sum(i["spend"] for i in o["inputs"] if i["hedge"] == k) for k in ("works", "partly", "barely", "untested", "none")}
        flow = tot + sum(x["sales"] for x in o["outputs"])
        o["cover"] = sig((sum(i["spend"] for i in pr) + sum(x["sales"] for x in outs)) / flow, 3) if flow else 0
        if u["reach"] != "through":
            for i in o["inputs"]:
                if not i["priced"]:
                    gap[i["c"]] = gap.get(i["c"], 0) + i["spend"]
        if u.get("hold"):
            o["no_rupee"] = u["hold"]
        elif o["cover"] < MIN_COVER:
            miss = sorted([(i["spend"], i["c"]) for i in o["inputs"] if not i["priced"]] + [(x["sales"], x["c"]) for x in o["outputs"] if not x["priced"]], reverse=True)[:3]
            o["no_rupee"] = "Only {:.0%} of what it buys and sells has a usable free price. Missing: {}.".format(o["cover"], ", ".join(names.get(c, c) for _, c in miss))
        else:
            o["bill_now"] = round(sum(i["spend"] * mk[i["c"]]["vs_fy"] for i in pr))
            o["sales_now"] = round(sum(x["sales"] * mk[x["c"]]["vs_fy"] for x in outs))
            # U is measured against today's price, so it applies to today's bill, not last year's.
            legs = [(i["spend"] * (1 + mk[i["c"]]["vs_fy"]), U[i["c"]]) for i in pr] + [(-x["sales"] * (1 + mk[x["c"]]["vs_fy"]), U[x["c"]]) for x in outs]
            d = [sum(v * u[p] for v, u in legs) for p in range(len(idx))]
            o["year"] = {k: round(v) for k, v in budget.summarise(d).items()}

        # share-price test, on the parts of the basket with a daily world price
        net = {c: w * cost for c, w in u["inputs"].items()}
        for c, w in u["sells"].items():
            net[c] = net.get(c, 0) - w * rev
        g = {c: v for c, v in net.items() if c in world and world[c]["p"] == "y" and world[c]["g"] != "C"}
        cover = sum(abs(v) for v in g.values()) / (sum(abs(v) for v in net.values()) or 1)
        eq = raw["equity"].get(u["ticker"]) or []
        if u.get("hold") and u["id"] == "vedanta":
            o["test"] = {"skip": "the listed company changed in June 2026"}
        elif cover < .4 or len(eq) < 500 or not nifty:
            o["test"] = {"skip": "less than 40% of its basket has a daily price" if cover < .4 else "too little share-price history"}
        else:
            den, Y, X = sum(abs(v) for v in g.values()), [], []
            for i in range(1, len(fridays)):
                f0, f1 = fridays[i - 1].isoformat(), fridays[i].isoformat()
                t0, t1 = (fridays[i - 1] - timedelta(1)).isoformat(), (fridays[i] - timedelta(1)).isoformat()   # Mumbai closes before New York
                if f0 < eq[0][0]:
                    continue
                ry = math.log(at(eq, f1) / at(eq, f0))
                if abs(ry) > .3:            # demergers and splits, not economics
                    continue
                x = sum(v * math.log(at(daily[world[c]["s"]], t1) / at(daily[world[c]["s"]], t0)) for c, v in g.items()) / den
                x += sum(g.values()) / den * math.log(at(fxd, t1) / at(fxd, t0))
                Y.append(ry)
                X.append([1.0, math.log(at(nifty, f1) / at(nifty, f0)), x])
            bb, se, r2 = regress.ols_hac(Y, X)
            t = bb[2] / se[2]
            o["test"] = {"beta": sig(bb[2], 3), "t": sig(t, 3), "p": sig(regress.p_two_sided(t), 3), "n": len(Y), "r2": sig(r2, 3), "cover": sig(cover, 3)}
            tests.append(o)
        com.append(o)
    for o, keep in zip(tests, regress.bh([x["test"]["p"] for x in tests])):
        o["test"]["verdict"] = ("hurts" if o["test"]["beta"] < 0 else "helps") if keep else "none"

    # 9. rupee and rates ------------------------------------------------------------------
    inr3, usd3 = raw["monthly"].get(RATES["inr3m"]), raw["monthly"].get(RATES["usd3m"])
    carry = None
    if inr3 and usd3:
        carry = {"inr": inr3[-1][1], "usd": usd3[-1][1], "premium": sig((1 + inr3[-1][1] / 100) / (1 + usd3[-1][1] / 100) - 1, 3),
                 "inr_asof": inr3[-1][0][:7], "usd_asof": usd3[-1][0]}
    fxr = dm(ln(fxm["USD"]))
    fs = dst[FX["USD"]]
    fsc = budget.scale(fs["ratio"], fs["half_life"])
    model = {
        "v": 2, "built": datetime.now(timezone.utc).isoformat(timespec="seconds"), "fetched": raw["fetched"], "fy": FY,
        "fx": {"usd": sig(fxnow["USD"], 5), "eur": sig(fxnow["EUR"], 5), "asof": fxd[-1][0], "vol": sig(fs["vol"], 3),
               "vs_fy": sig(fxnow["USD"] / (sum(fxm["USD"][m] for m in fy) / len(fy)) - 1),
               "year": {k: sig(v) for k, v in budget.summarise(budget.uplift(fxr, fsc, idx, widen=budget.stretch(rule, budget.width(fxr, fsc, idx)))).items()}},
        "carry": carry, "markets": mk, "hist": hist,
        "sim": {"months": [months[1], months[-1]], "paths": budget.PATHS, "block": budget.BLOCK, "seed": budget.SEED,
                "ret": {c: [round(x, 5) for x in v] for c, v in Rp.items() if c in used},
                "wret": {c: [round(x, 5) for x in v] for c, v in Rw.items()}, "wscale": scales},
        "companies": com, "fits": fits, "fx_only": fx_only, "instruments": INSTR, "episodes": eps,
        "contracts": contracts, "calendar": load("calendar.json")["events"], "corrections": fix,
        "hedge": hedge,
        "sheet": {**{c: {"n": names[c], "fam": s["fam"], "listed": cls(c), "dep": (s.get("ind") or {}).get("dep"), "fix": c in fixes} for c, s in sheet.items()},
                  "coaldom": {"n": names["coaldom"], "fam": "gas", "listed": "none", "dep": 0, "fix": False}},
        "families": load("commodities.json")["families"],
        "checks": {"var": {s: {"bt95": d["bt95"], "bt99": d["bt99"], "var99": sig(d["var99"], 3)} for s, d in dst.items()},
                   "feed_names": {m["s"]: m["n"] for m in reversed(list(world.values()))},
                   "fin": fin_check, "rejected": rejected, "year": year_check,
                   "spot": [dict(x, est=next(i["spend"] for o in com if o["id"] == x["id"] for i in o["inputs"] if i["c"] == x["c"])) for x in spot],
                   "jet": uni["_meta"]["jet_check"],
                   "unlock": sorted(({"c": c, "n": names.get(c, c), "spend": s} for c, s in gap.items()), key=lambda x: -x["spend"])[:12]},
    }
    p = os.path.join(DATA, "model.json")
    with open(p, "w", encoding="utf-8") as f:
        json.dump(model, f, ensure_ascii=False, separators=(",", ":"))
    print(f"model.json {os.path.getsize(p) // 1024} KB | {len(world)}/{len(MARKETS)} world prices, {sum(s['kind'] == 'india' for s in src.values())}/{len(INDIA)} Indian prices | "
          f"{sum('year' in o for o in com)}/{len(com)} companies in rupees | months {months[1]}..{months[-1]} | rejected {rejected}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
