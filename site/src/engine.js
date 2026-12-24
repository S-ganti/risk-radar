// The same calculation as engine/budget.py, with the same random numbers, so a
// slider on the page and the nightly job give the same answer. tests/engine.test.js
// checks the two against each other.
const Engine = (() => {
  function mulberry32(a) {
    return () => {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function drawIndex(n, paths, months, block, seed) {
    const rnd = mulberry32(seed), out = new Int16Array(paths * months);
    for (let p = 0, k = 0; p < paths; p++) {
      let i = Math.floor(rnd() * n);
      out[k++] = i;
      for (let h = 1; h < months; h++) {
        i = rnd() < 1 / block ? Math.floor(rnd() * n) : (i + 1) % n;
        out[k++] = i;
      }
    }
    return out;
  }
  // Average price over the next year against today's, for every path.
  function uplift(ret, ratio, halfLife, widen, idx, months) {
    const paths = idx.length / months, out = new Float64Array(paths), sc = [];
    for (let h = 0; h < months; h++) sc.push(1 + (ratio - 1) * Math.pow(0.5, h / halfLife));
    for (let p = 0, k = 0; p < paths; p++) {
      let c = 0, s = 0;
      for (let h = 0; h < months; h++) { c += ret[idx[k++]] * sc[h]; s += Math.exp(c); }
      out[p] = Math.pow(s / months, widen) - 1;
    }
    return out;
  }
  function quantile(sorted, q) {
    const pos = q * (sorted.length - 1), lo = Math.floor(pos), hi = Math.min(lo + 1, sorted.length - 1);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
  }
  function create(model) {
    const S = model.sim, n = S.ret[Object.keys(S.ret)[0]].length, cache = {};
    const idx = drawIndex(n, S.paths, 12, S.block, S.seed);
    const paid = c => cache['p' + c] || (cache['p' + c] = uplift(S.ret[c], model.markets[c].ratio, model.markets[c].hl, model.markets[c].k, idx, 12));
    const contract = i => cache['w' + i] || (cache['w' + i] = uplift(S.wret[i], S.wscale[i][0], S.wscale[i][1], S.wscale[i][2], idx, 12));
    // opt.cover[c] 0..1, opt.indexed[c] true when the supplier invoices off the benchmark, opt.pass 0..1
    function losses(co, opt = {}) {
      const out = new Float64Array(S.paths), keep = 1 - (opt.pass || 0);
      for (const x of co.inputs) {
        if (!x.priced) continue;
        const h = model.hedge[x.c], cov = (opt.cover || {})[x.c] || 0, w = h.i ? contract(h.i) : null;
        const own = w && (opt.indexed || {})[x.c] ? w : paid(x.c), ratio = own === w ? 1 : (h.ratio || 0), now = x.spend * (1 + model.markets[x.c].vs_fy);
        for (let p = 0; p < out.length; p++) out[p] += now * (own[p] * keep - (cov && w ? cov * ratio * w[p] : 0));
      }
      for (const y of co.outputs) {
        if (!y.priced) continue;
        const u = paid(y.c), now = y.sales * (1 + model.markets[y.c].vs_fy);
        for (let p = 0; p < out.length; p++) out[p] -= now * u[p];
      }
      return out;
    }
    return { losses, paid, contract };
  }
  return { create, quantile, mulberry32, drawIndex, uplift };
})();
if (typeof module !== 'undefined') module.exports = Engine;
