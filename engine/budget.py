"""
What a year of buying could cost.

A company does not buy its inputs on one day. It buys every month for a year, at
roughly that month's average price. So the risk that matters is the average of
twelve uncertain prices, in rupees, not one shock applied to a year's spend.

Method: stationary block bootstrap (Politis and Romano, 1994). Take the last nine
years of monthly returns for every market and the rupee together, draw blocks
averaging three months, and walk each path forward twelve months. Whole months are
drawn at once, so markets that fell together stay together: no correlation matrix
or copula has to be assumed. Returns are de-meaned, so nothing here is a price
forecast. Each market is then scaled to its current volatility, fading back to
normal at the half-life measured by its own GARCH fit.

site/src/engine.js runs the same algorithm with the same random numbers so the
sliders on the page and the nightly job agree; tests/engine.test.js checks that.
"""
import math

PATHS, MONTHS, BLOCK, SEED = 4000, 12, 3, 20261224


def mulberry32(seed):
    a = seed & 0xFFFFFFFF

    def imul(x, y):
        return (x * y) & 0xFFFFFFFF

    def rnd():
        nonlocal a
        a = (a + 0x6D2B79F5) & 0xFFFFFFFF
        t = imul(a ^ (a >> 15), 1 | a)
        t = ((t + imul(t ^ (t >> 7), 61 | t)) & 0xFFFFFFFF) ^ t
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296
    return rnd


def draw_index(n_rows, paths=PATHS, months=MONTHS, block=BLOCK, seed=SEED):
    """Row numbers to use for every path and month, shared by every market."""
    rnd, out = mulberry32(seed), []
    for _ in range(paths):
        i = int(rnd() * n_rows)
        row = [i]
        for _ in range(months - 1):
            i = int(rnd() * n_rows) if rnd() < 1 / block else (i + 1) % n_rows
            row.append(i)
        out.append(row)
    return out


def vol_ratio(recent, normal):
    """Current volatility against normal, capped at 1.5 either way.

    The shock that raised current volatility is also in the history being drawn from, so an
    uncapped ratio counts it twice. In back-tests the cap scored the same as no cap.
    """
    return min(1.5, max(1 / 1.5, recent / normal))


def scale(ratio, half_life, months=MONTHS):
    return [1 + (ratio - 1) * 0.5 ** (h / half_life) for h in range(months)]


def uplift(ret, sc, idx, fx=None, fx_sc=None, widen=1.0):
    """Average price over the year against today's, per path. 0.10 = 10% dearer.

    `widen` stretches the finished yearly outcome in logs, which is the quantity it was
    calibrated on. Stretching the monthly returns instead compounds a single large month
    (jet fuel, March 2026) into moves nobody has ever seen.
    """
    out = []
    for row in idx:
        c = s = 0.0
        for h, i in enumerate(row):
            c += ret[i] * sc[h]
            if fx is not None:
                c += fx[i] * fx_sc[h]
            s += math.exp(c)
        out.append((s / len(row)) ** widen - 1)
    return out


def fan(ret, sc, idx, fx=None, fx_sc=None, qs=(0.05, 0.25, 0.5, 0.75, 0.95), widen=1.0):
    """Price-level quantiles for each month ahead, relative to today."""
    cols = [[] for _ in idx[0]]
    for row in idx:
        c = 0.0
        for h, i in enumerate(row):
            c += ret[i] * sc[h] + (fx[i] * fx_sc[h] if fx is not None else 0)
            cols[h].append(c)
    res = []
    for col in cols:
        col.sort()
        res.append([round(math.exp(widen * quantile(col, q)), 4) for q in qs])
    return res


def quantile(sorted_x, q):
    pos = q * (len(sorted_x) - 1)
    lo = int(pos)
    hi = min(lo + 1, len(sorted_x) - 1)
    return sorted_x[lo] + (sorted_x[hi] - sorted_x[lo]) * (pos - lo)


def width(ret, sc, idx):
    """How wide the unstretched 5% to 95% yearly range is, in logs."""
    s = sorted(uplift(ret, sc, idx))
    return math.log(1 + quantile(s, .95)) - math.log(1 + quantile(s, .05))


def stretch(rule, w):
    """How far to widen a market's yearly range. Never narrows it."""
    a, b = rule
    return max(1.0, a * w ** -b)


def _need(y, lo, hi):
    edge = hi if y > 0 else lo
    return y / edge if edge * y > 0 else 9.0


def score(rows, rule):
    """Share of outcomes inside the range, above it, below it, and the pinball loss (lower is better)."""
    inside = above = below = loss = 0
    for y, lo, hi in rows:
        k = stretch(rule, hi - lo)
        lo, hi = lo * k, hi * k
        above += y > hi
        below += y < lo
        inside += lo <= y <= hi
        loss += .95 * (y - hi) if y > hi else .05 * (hi - y)
        loss += .05 * (y - lo) if y > lo else .95 * (lo - y)
    n = len(rows)
    return inside / n, above / n, below / n, 1000 * loss / n


def fit_stretch(rows, cover=.90):
    """Learn the stretch from past misses. rows: (what happened, low edge, high edge), all in logs.

    The bootstrap is too narrow for calm markets, which trend, and about right for jumpy
    ones, whose past jumps are already in the draw. So the stretch falls as the range gets
    wider. b is chosen by pinball loss, a so that `cover` of the past falls inside.
    """
    best = None
    for i in range(16):
        b = i * .05
        a = quantile(sorted(_need(y, lo, hi) * (hi - lo) ** b for y, lo, hi in rows), cover)
        loss = score(rows, (a, b))[3]
        if best is None or loss < best[0]:
            best = (loss, a, b)
    return best[1], best[2]


def summarise(deltas):
    s = sorted(deltas)
    n = len(s)
    tail = s[int(n * 0.95):]
    return {"p5": quantile(s, .05), "p50": quantile(s, .5), "p95": quantile(s, .95),
            "es95": sum(tail) / len(tail), "p99": quantile(s, .99)}
