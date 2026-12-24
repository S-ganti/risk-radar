// ------------------------------------------------------------------ stream --
// One engine for every flowing picture. A leg is a ribbon between two nodes:
//   { a: [u, v, size], b: [u, v, size], st, lost, next, ... }
// u runs along the flow and v across it, in pixels. Every moving line stands for the same
// number of rupees. On the last leg a share of them, `lost`, falls away: that is the share
// of price variance the best contract did not remove, so the motion is the measurement.
const smooth = s => s * s * s * (s * (s * 6 - 15) + 10);
function rgb(name) { const h = css(name).replace('#', ''), f = h.length === 3 ? [...h].map(c => c + c).join('') : h; return [0, 2, 4].map(i => parseInt(f.slice(i, i + 2), 16)); }
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const blend = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));

function stream(el, W, H, tall) {
  const dpr = Math.min(2, devicePixelRatio || 1), make = () => { const c = document.createElement('canvas'); c.width = W * dpr; c.height = H * dpr; c.style.cssText = `width:${W}px;height:${H}px`; el.prepend(c); const x = c.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); return x; };
  const fx = make(), base = make(); let grey, col; const ink = () => { grey = rgb('--ink3'); col = Object.fromEntries(ORDER.map(s => [s, rgb('--' + s)])); }; ink();
  let legs = [], first = [], total = 0, pick = null, on = true, vis = true, P = [], last = 0;
  const at = (l, s, a) => { const e = smooth(s), u = l.a[0] + (l.b[0] - l.a[0]) * s, v = l.a[1] + (l.b[1] - l.a[1]) * e + (l.a[2] + (l.b[2] - l.a[2]) * e) * a; return tall ? [v, u] : [u, v]; };

  let printing = false;                // on paper: flat colours, which every PDF viewer draws
  function paint() {
    base.clearRect(0, 0, W, H);
    for (const l of legs) {
      const dim = pick && !pick(l) ? .16 : 1, c = col[l.st], p = at(l, 0, 0), q = at(l, 1, 0), g = tall ? base.createLinearGradient(0, p[1], 0, q[1]) : base.createLinearGradient(p[0], 0, q[0], 0);
      if (l.next) { g.addColorStop(0, rgba(grey, .13 * dim)); g.addColorStop(.45, rgba(blend(grey, c, .55), .2 * dim)); g.addColorStop(1, rgba(c, .36 * dim)); }
      else { if (l.from) g.addColorStop(0, rgba(grey, .16 * dim)); g.addColorStop(l.from ? .5 : 0, rgba(c, .36 * dim)); g.addColorStop(1, rgba(c, (.52 - .5 * l.lost) * dim)); }
      base.fillStyle = printing ? rgba(l.next ? blend(grey, c, .55) : c, l.next ? .2 : .3) : g; base.beginPath();
      for (let i = 0; i <= 26; i++) base.lineTo(...at(l, i / 26, 0));
      for (let i = 26; i >= 0; i--) base.lineTo(...at(l, i / 26, 1));
      base.fill();
    }
    if (printing) rest(base); else if (quiet()) rest();
  }
  function rest(on = fx) {             // the same picture for readers who want no motion
    if (on === fx) fx.clearRect(0, 0, W, H); on.lineWidth = 1;
    for (const l of legs) {
      if (pick && !pick(l)) continue; const n = Math.max(1, Math.round(l.a[2] / 7));
      for (let j = 0; j < n; j++) { const end = l.next || (j + .5) / n > l.lost ? 1 : .55, a = (j + .5) / n; on.strokeStyle = rgba(l.next ? blend(grey, col[l.st], .6) : col[l.st], .55); on.beginPath(); for (let i = 0; i <= 24; i++) on.lineTo(...at(l, i / 24 * end, a)); on.stroke(); }
    }
  }
  // On paper: light colours, still lines, one layer (the upper canvas would print as white).
  // boot.js switches the theme first.
  const paper = () => { printing = true; fx.canvas.style.display = 'none'; ink(); paint(); }, screen = () => { printing = false; fx.canvas.style.display = ''; ink(); paint(); if (!quiet()) fx.clearRect(0, 0, W, H); };
  addEventListener('beforeprint', paper); addEventListener('afterprint', screen);
  // Where a line was `back` frames ago, on its own path. Tails are redrawn from this every frame,
  // so they bend with the flow while the timeline moves.
  const TAIL = 15, span = l => Math.abs(l.b[0] - l.a[0]) || 1;
  function spot(p, back) {
    let l = p.l, a = p.a, s = p.s - p.v * back / span(l); if (s < 0 && p.pl) { s = 1 + s * span(l) / span(p.pl); l = p.pl; a = p.pa; }
    const q = at(l, clamp(s, 0, 1), a), g = Math.max(0, p.fall - back), d = .015 * g * g; if (d) q[tall ? 0 : 1] += tall ? d * (p.a - .5) * 1.6 : d; return q;
  }
  function born(p, spread) {
    let u = Math.random() * total, i = 0; while (i < first.length - 1 && (u -= first[i].a[2]) > 0) i++;
    p.l = first[i]; p.a = .04 + Math.random() * .92; p.s = 0; p.v = 1.15 + Math.random() * .75; p.end = 2; if (!p.l.next) fate(p); p.w = Math.random() < .25 ? 2 : 1.25; p.fall = 0; p.life = 1; p.pl = null;
    if (spread) { p.s = Math.random(); if (p.l.next && Math.random() < .45) hop(p); }
    return p;
  }
  function hop(p) { const l = p.l, n = l.next; if (!n) return false; p.pl = l; p.pa = p.a; p.a = clamp((l.b[1] + l.b[2] * p.a - n.a[1]) / (n.a[2] || 1), .02, .98); p.l = n; fate(p); return true; }
  function fate(p) { p.end = Math.random() < p.l.lost ? .22 + Math.random() * .5 : 2; }
  const bins = {}, put = (k, a, b, c, d) => (bins[k] || (bins[k] = [])).push(a, b, c, d);
  function frame(t) {
    if (!on) return; requestAnimationFrame(frame);
    if (!vis || document.hidden || quiet() || !first.length) { last = t; return; }
    const dt = clamp((t - last) / 16.7, .3, 2.5); last = t;
    fx.clearRect(0, 0, W, H);
    for (const p of P) {
      const l = p.l, end = 1 + p.v * TAIL / span(l); p.s += p.v * dt / span(l);
      if (l.next && p.s >= 1) { p.s = 0; hop(p); }
      else if (p.s >= end || p.life <= 0) born(p);
      if (!p.l.next && p.s > p.end) { p.fall += dt; p.life -= .017 * dt; }
      if (pick && !pick(p.l)) continue;
      let a = spot(p, 0); const leg = p.l.next ? (p.s < .4 ? 0 : 1) : 2, old = p.life > .66 ? 0 : p.life > .33 ? 1 : 2;
      for (let i = 0; i < 3; i++) { const b = spot(p, (i + 1) * TAIL / 3); put(`${p.l.st}|${leg}|${i + old}|${p.w}`, a[0], a[1], b[0], b[1]); a = b; }
    }
    fx.lineCap = 'round';
    for (const k in bins) {
      const b = bins[k]; if (!b.length) continue; const [st, leg, life, w] = k.split('|');
      fx.strokeStyle = rgba(leg === '2' ? col[st] : blend(grey, col[st], leg === '1' ? .8 : .2), [.95, .6, .32, .18, .08][life] * (leg === '0' ? .6 : 1)); fx.lineWidth = +w; fx.beginPath();
      for (let i = 0; i < b.length; i += 4) { fx.moveTo(b[i], b[i + 1]); fx.lineTo(b[i + 2], b[i + 3]); }
      fx.stroke(); b.length = 0;
    }
  }
  const io = 'IntersectionObserver' in window ? new IntersectionObserver(a => { vis = a[0].isIntersecting; }) : null; io && io.observe(el);
  requestAnimationFrame(frame);
  return {
    // Legs are changed in place while the timeline moves, so lines keep their course.
    set(list) { legs = list; first = legs.filter(l => !l.fed); total = sum(first, l => l.a[2]); if (!P.length) P = Array.from({ length: Math.round(clamp(W * H / 950, 200, 820)) }, () => born({}, true)); paint(); },
    focus(f) { pick = f; paint(); if (!quiet()) fx.clearRect(0, 0, W, H); },
    paint, wake() { fx.clearRect(0, 0, W, H); if (quiet()) rest(); },
    hit(x, y) { const u = tall ? y : x, v = tall ? x : y; for (let i = legs.length - 1; i >= 0; i--) { const l = legs[i], s = (u - l.a[0]) / (l.b[0] - l.a[0]); if (s < 0 || s > 1) continue; const e = smooth(s), top = l.a[1] + (l.b[1] - l.a[1]) * e, h = l.a[2] + (l.b[2] - l.a[2]) * e; if (v >= top - 1 && v <= top + h + 1) return l; } return null; },
    stop() { on = false; io && io.disconnect(); removeEventListener('beforeprint', paper); removeEventListener('afterprint', screen); }
  };
}
