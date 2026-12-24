"""
Volatility-weighted historical simulation (Hull and White, 1998), and its test.

Plain historical simulation asks "how bad were the worst 1% of days?" and gives a
calm market yesterday's crisis or a crisis yesterday's calm. The September engine
used it and its own back-test rejected it at 99% for four markets out of five.

Here every past return is divided by the volatility of its day, the quantile is
taken from those standardised returns, and the answer is multiplied by today's
volatility. Both versions are tested on the same days and both results are
published, including where the new one still fails.
"""
import bisect
import math

from . import var as _var

LAM = 0.94


def ewma_path(rets, lam=LAM, warm=60):
    v = sum(r * r for r in rets[:warm]) / warm
    out = []
    for r in rets:
        out.append(math.sqrt(v))          # volatility known BEFORE this return
        v = lam * v + (1 - lam) * r * r
    return out, math.sqrt(v)


def _q(win, a):
    pos = (1 - a) * (len(win) - 1)
    lo = int(pos)
    return win[lo] + (win[lo + 1] - win[lo]) * (pos - lo)


def var_today(rets, alpha=0.99, window=1000):
    sig, nxt = ewma_path(rets)
    sig = [max(s, 1e-9) for s in sig]
    z = sorted(r / s for r, s in zip(rets[-window:], sig[-window:]))
    return -_q(z, alpha) * nxt


def _roll(x, mult, rets, alpha, window):
    """Out-of-sample exceedances: 1 where the loss beat yesterday's estimate."""
    win = sorted(x[:window])
    hits = []
    for t in range(window, len(rets)):
        hits.append(1 if rets[t] < _q(win, alpha) * mult[t] else 0)
        win.pop(bisect.bisect_left(win, x[t - window]))
        bisect.insort(win, x[t])
    return hits


def compare(rets, alpha, window=1000):
    sig, _ = ewma_path(rets)
    sig = [max(s, 1e-9) for s in sig]
    z = [r / s for r, s in zip(rets, sig)]
    ones = [1.0] * len(rets)
    out = {}
    for name, x, m in (("plain", rets, ones), ("weighted", z, sig)):
        h = _roll(x, m, rets, alpha, window)
        k = _var.kupiec_pof(h, alpha)
        c = _var.christoffersen_independence(h)
        out[name] = {"n": len(h), "hits": sum(h), "expected": round(len(h) * (1 - alpha), 1),
                     "count_p": k["p_value"], "cluster_p": (c or {}).get("p_value"),
                     "ok": k["p_value"] is not None and k["p_value"] >= 0.05}
    return out
