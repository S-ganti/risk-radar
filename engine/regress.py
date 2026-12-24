"""
Does the share price agree with the cost map?

The cost shares in this tool are estimates. The one outside check that covers every
listed company is the market: if a company really absorbs its input costs, its
shares should fall, relative to the market, in weeks when its own basket gets
dearer. Standard exposure regression (Jorion, 1990):

    company return = a + b_market x Nifty + b_basket x own input basket in rupees

Newey-West errors, because weekly returns overlap in volatility. Testing 60
companies at 5% would throw up three false hits by luck, so significance is judged
after Benjamini-Hochberg control of the false-discovery rate.
"""
import math


def ols_hac(y, X, lags=4):
    n, k = len(y), len(X[0])
    XtX = [[sum(X[t][i] * X[t][j] for t in range(n)) for j in range(k)] for i in range(k)]
    Xty = [sum(X[t][i] * y[t] for t in range(n)) for i in range(k)]
    inv = invert(XtX)
    b = [sum(inv[i][j] * Xty[j] for j in range(k)) for i in range(k)]
    e = [y[t] - sum(b[i] * X[t][i] for i in range(k)) for t in range(n)]
    S = [[0.0] * k for _ in range(k)]
    for L in range(lags + 1):
        w = 1 - L / (lags + 1)
        for t in range(L, n):
            for i in range(k):
                for j in range(k):
                    v = e[t] * e[t - L] * X[t][i] * X[t - L][j]
                    S[i][j] += w * (v if L == 0 else v + e[t] * e[t - L] * X[t - L][i] * X[t][j])
    V = mul(mul(inv, S), inv)
    se = [math.sqrt(max(V[i][i], 1e-18)) for i in range(k)]
    my = sum(y) / n
    r2 = 1 - sum(x * x for x in e) / sum((v - my) ** 2 for v in y)
    return b, se, r2


def mul(A, B):
    return [[sum(A[i][m] * B[m][j] for m in range(len(B))) for j in range(len(B[0]))] for i in range(len(A))]


def invert(M):
    n = len(M)
    A = [list(map(float, r)) + [1.0 if i == j else 0.0 for j in range(n)] for i, r in enumerate(M)]
    for c in range(n):
        p = max(range(c, n), key=lambda r: abs(A[r][c]))
        if abs(A[p][c]) < 1e-15:
            raise ValueError("singular")
        A[c], A[p] = A[p], A[c]
        d = A[c][c]
        A[c] = [x / d for x in A[c]]
        for r in range(n):
            if r != c and A[r][c]:
                f = A[r][c]
                A[r] = [x - f * y for x, y in zip(A[r], A[c])]
    return [r[n:] for r in A]


def p_two_sided(t):
    return math.erfc(abs(t) / math.sqrt(2))


def bh(pvals, q=0.10):
    """Benjamini-Hochberg: which of these survive at false-discovery rate q."""
    order = sorted(range(len(pvals)), key=lambda i: pvals[i])
    cut = -1
    for rank, i in enumerate(order, 1):
        if pvals[i] <= q * rank / len(pvals):
            cut = rank
    keep = set(order[:cut]) if cut > 0 else set()
    return [i in keep for i in range(len(pvals))]


def hedge_fit(exposure, instrument, split=0.6):
    """Minimum-variance ratio fitted on the early part, scored on the later part."""
    n = len(exposure)
    k = int(n * split)

    def beta(a, b):
        ma, mb = sum(a) / len(a), sum(b) / len(b)
        vb = sum((x - mb) ** 2 for x in b)
        return sum((x - ma) * (y - mb) for x, y in zip(a, b)) / vb if vb else 0.0

    def var(a):
        m = sum(a) / len(a)
        return sum((x - m) ** 2 for x in a) / (len(a) - 1)
    h0 = beta(exposure[:k], instrument[:k])
    res = [e - h0 * f for e, f in zip(exposure[k:], instrument[k:])]
    fit = [e - h0 * f for e, f in zip(exposure[:k], instrument[:k])]
    return {"ratio": beta(exposure, instrument), "fit": 1 - var(fit) / var(exposure[:k]),
            "oos": 1 - var(res) / var(exposure[k:]), "n_test": n - k}
