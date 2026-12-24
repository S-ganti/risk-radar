#!/usr/bin/env python3
"""
Real model calculations over the price history the daily pipeline fetches.

Writes data/risk.json:
  series   per-market GARCH(1,1) fit, GPD tail fit, VaR/ES cross-check, and a
           rolling out-of-sample coverage backtest
  joint    correlation matrix, t-copula degrees of freedom, tail dependence
  meta     what was computed, what was refused, and why

Nothing here is estimated from a rating. Where the data cannot support a
calculation the entry carries an `error` string and the dashboard shows the
reason instead of a number.

Run after pipeline.py (which populates data/raw/):
    python scripts/pipeline.py && python scripts/compute_risk.py
"""
import json
import os
import sys
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from engine import copula, evt, garch, stats, var  # noqa: E402

DATA = os.path.join(ROOT, "data")
RAW = os.path.join(DATA, "raw")

def load_series():
    """data/raw/<id>.json written by pipeline.py: [(date, close)] ascending."""
    out = {}
    if not os.path.isdir(RAW):
        return out
    for fn in sorted(os.listdir(RAW)):
        if not fn.endswith(".json"):
            continue
        try:
            with open(os.path.join(RAW, fn), encoding="utf-8") as f:
                rows = json.load(f)
            if isinstance(rows, list) and len(rows) >= 40:
                out[fn[:-5]] = [(d, float(v)) for d, v in rows]
        except Exception as e:  # noqa: BLE001
            print(f"  ! skipped {fn}: {e}", file=sys.stderr)
    return out


def analyse_series(cid, closes, freq_daily):
    rets = [r for _d, r in stats.log_returns(closes)]
    n = len(rets)
    out = {"id": cid, "n_returns": n, "asof": closes[-1][0],
           "frequency": "daily" if freq_daily else "monthly",
           "last_price": closes[-1][1]}
    if n < 40:
        out["error"] = f"only {n} returns — nothing can be estimated"
        return out

    ann = 252 ** 0.5 if freq_daily else 12 ** 0.5
    ew = stats.ewma_vol_series(rets) if freq_daily else stats.rolling_std_series(rets)
    if ew:
        out["ewma_sigma"] = round(ew[-1], 6)
        out["ewma_sigma_annual"] = round(ew[-1] * ann, 4)
        out["vol_percentile_5y"] = stats.percentile_rank(ew, ew[-1])

    out["skewness"] = round(stats.skewness(rets), 3)
    out["excess_kurtosis"] = round(stats.excess_kurtosis(rets), 3)
    out["normality_note"] = (
        "Excess kurtosis above 1 means a normal VaR understates the tail; the "
        "historical and EVT figures are the ones to quote."
        if stats.excess_kurtosis(rets) > 1 else
        "Return distribution is close enough to normal that the three VaR "
        "estimators should broadly agree.")

    g = garch.fit(rets)
    if g:
        out["garch"] = g
        h = 21 if freq_daily else 1
        out["garch_forecast"] = garch.forecast(g, h)
    else:
        out["garch"] = {"error": f"need >= 250 observations to identify GARCH(1,1), have {n}"}

    sigma = g["sigma_next"] if g else (ew[-1] if ew else None)
    out["var"] = {}
    horizons = [1, 10, 21] if freq_daily else [1]
    for a in (0.95, 0.99):
        for h in horizons:
            key = f"{int(a*100)}_{h}"
            cc = var.cross_check(rets, alpha=a, horizon=h,
                                 sigma=sigma if h == 1 else None)
            out["var"][key] = cc

    if freq_daily and n >= 1030:
        out["backtest_99"] = var.backtest(rets, 0.99, window=1000)
    if freq_daily and n >= 280:
        out["backtest_95"] = var.backtest(rets, 0.95, window=250)

    tail = evt.fit_pot(rets, 0.90, side="loss")
    if "error" not in tail:
        tail.pop("mean_excess", None)      # kept out of the published payload for size
        tail["tail_table"] = evt.tail_table(tail)
    out["evt"] = tail
    return out


def main():
    print("Loading price history…")
    series = load_series()
    if not series:
        print("No data/raw series found — run scripts/pipeline.py first.", file=sys.stderr)
        return 1
    try:
        with open(os.path.join(DATA, "latest.json"), encoding="utf-8") as f:
            latest = json.load(f)
    except FileNotFoundError:
        latest = {}
    freqs = {k: (v.get("freq") == "D") for k, v in (latest.get("vols") or {}).items()}

    print(f"Analysing {len(series)} series…")
    out_series, refused = {}, []
    for cid, closes in sorted(series.items()):
        daily = freqs.get(cid, len(closes) > 400)
        res = analyse_series(cid, closes, daily)
        out_series[cid] = res
        flag = ""
        if res.get("garch", {}).get("error"):
            flag += " garch:no"
        if res.get("evt", {}).get("error"):
            flag += " evt:no"
            refused.append(f"{cid}: {res['evt']['error']}")
        print(f"  {cid:9s} n={res['n_returns']:5d}"
              f" sigma={res.get('ewma_sigma', float('nan')):.4f}"
              f" xi={res.get('evt', {}).get('xi', '—')}{flag}")

    # ---- joint dependence on monthly returns (uniform across daily and monthly) --
    print("Estimating joint dependence…")
    mret = {cid: stats.monthly_log_returns(cl) for cid, cl in series.items()}
    mret = {k: v for k, v in mret.items() if len(v) >= 24}
    cm = copula.corr_matrix(mret, min_obs=24)
    dfe = copula.estimate_df(mret)
    ids, rows = copula.align(mret)
    tail_dep = {}
    if rows and len(rows) >= 100:
        cols = {ids[i]: [r[i] for r in rows] for i in range(len(ids))}
        for i in range(len(ids)):
            for j in range(i + 1, len(ids)):
                td = copula.empirical_tail_dependence(cols[ids[i]], cols[ids[j]], q=0.90)
                if td:
                    tail_dep[f"{ids[i]}|{ids[j]}"] = td
    top_td = sorted(tail_dep.items(), key=lambda kv: -kv[1])[:12]
    _, meta = copula.simulate(cm["matrix"], [1.0] * len(cm["ids"]), paths=10,
                              df=dfe["df"], seed=1)
    joint = {
        "ids": cm["ids"], "pairs": cm["pairs"],
        "measured_pairs": cm["measured_pairs"], "total_pairs": cm["total_pairs"],
        "t_copula": dfe,
        "psd_repaired": bool(meta.get("psd_repaired")),
        "aligned_months": len(rows),
        "top_tail_dependence": [{"pair": k, "lambda": v} for k, v in top_td],
        "note": ("A Gaussian copula implies zero tail dependence. Measured joint "
                 "exceedance rates above zero are the reason the t copula with "
                 f"df={dfe['df']} is used for joint stress."),
    }

    payload = {
        "generated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "engine_version": "1.0.0",
        "series": out_series,
        "joint": joint,
        "meta": {
            "series_analysed": len(out_series),
            "refused": refused,
            "method_notes": [
                "GARCH(1,1) fitted by maximum likelihood (Nelder-Mead) on log returns; "
                "stationarity enforced by parameterisation, not by clipping.",
                "VaR/ES reported three ways — historical simulation, normal parametric "
                "and Student-t Monte Carlo. Disagreement between them is reported "
                "rather than resolved: it is information about the tail.",
                "Historical simulation at 99% needs about 1,000 observations to be "
                "stable; where the window is thinner the backtest says so and the "
                "verdict does not blame the model.",
                "GPD peaks-over-threshold fitted by probability-weighted moments to "
                "losses beyond the 90th percentile, with method-of-moments as a "
                "stability check. Fitted to market returns, never to simulator output.",
                "Joint stress uses a Student-t copula whose degrees of freedom are "
                "estimated from pooled excess kurtosis, because a Gaussian copula "
                "assigns vanishing probability to the joint moves this book is "
                "exposed to.",
                "Company rupee figures are not computed here. scripts/build_model.py writes them to "
                "data/model.json: the earlier version left out the rupee, applied a three-month shock "
                "to a full year of cost, and used assumed pass-through rates.",
            ],
        },
    }
    path = os.path.join(DATA, "risk.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=1)
    size = os.path.getsize(path) / 1024
    print(f"\nWrote data/risk.json — {len(out_series)} series, {size:.0f} KB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
