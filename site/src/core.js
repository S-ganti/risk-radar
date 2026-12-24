// ------------------------------------------------------------------ helpers --
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sum = (a, f = x => x) => a.reduce((t, x) => t + f(x), 0);
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
let M, E, CO = {};

const num = (v, d = 0) => Number(v).toLocaleString('en-IN', { maximumFractionDigits: d, minimumFractionDigits: d }).replace('-', '−');
// Rupees crore, switching to lakh crore where a reader would.
function cr(v, sign) {
  const a = Math.abs(v), s = v < 0 ? '−' : sign ? '+' : '';
  if (a >= 1e5) return `${s}₹${num(a / 1e5, a >= 1e6 ? 1 : 2)} lakh cr`;
  return `${s}₹${num(a >= 1000 ? Math.round(a / 10) * 10 : a)} cr`;
}
const pct = (v, sign, d) => { d = d ?? (Math.abs(v) < .1 && v ? 1 : 0); const z = Math.abs(v) * 100 < .5 / 10 ** d; return `${z ? '' : v < 0 ? '−' : sign ? '+' : ''}${num(Math.abs(v) * 100, d)}%`; };
// Whole rupees out of ₹100 that always add up to 100: round down, then give the rest to the largest remainders.
const shares = v => { const t = sum(v, x => x), e = v.map(x => t ? x / t * 100 : 0), r = e.map(Math.floor); let left = t ? 100 - sum(r, x => x) : 0; e.map((x, i) => [x - r[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { r[i]++; left--; } }); return r; };
const day = s => { const [y, m, d] = s.split('-'); return `${d ? +d + ' ' : ''}${MON[m - 1]} ${y}`; };
const lower = s => /^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : /y$/.test(w) ? '' : 's'}`.replace(/(\d+) (.*)y$/, (m, a, b) => a === '1' ? m : `${a} ${b}ies`);

const STATUS = {
  works: { t: 'A hedge that works', d: 'Removed 60% or more of the price variance' },
  partly: { t: 'Partial hedge', d: 'Removed 25% to 60%' },
  barely: { t: 'Barely helps', d: 'Removed under 25%, or made it worse' },
  untested: { t: 'Contract, no free price', d: 'Exists, but cannot be tested without paid data' },
  none: { t: 'No contract', d: 'Nothing listed anywhere covers it' }
};
const ORDER = Object.keys(STATUS);
const REACH = { absorbs: 'Absorbs it', late: 'Passes it on late', through: 'Passes it through', sells: 'Sells it' };
const nm = c => (M.markets[c] || M.sheet[c] || { n: c }).n;
const keyHTML = (list = ORDER) => `<div class="key">${list.map(k => `<span><i class="sw s-${k}"></i>${STATUS[k].t}</span>`).join('')}</div>`;
const bears = c => c.reach === 'absorbs' || c.reach === 'late';
const oneIn = () => Math.round(1 / M.checks.year.above);
const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { /* private window */ } } };
let calm = store.get('rr-calm') === '1';           // the reader's own pause button
const quiet = () => still || calm;

// Run fn the first time el is on screen. The timer covers printing and hidden tabs.
function onSee(el, fn) {
  let done = false; const go = () => { if (done) return; done = true; io && io.disconnect(); if (el.isConnected) fn(); };
  const io = 'IntersectionObserver' in window ? new IntersectionObserver(a => a[0].isIntersecting && go(), { rootMargin: '0px 0px -60px' }) : null;
  io ? io.observe(el) : go(); setTimeout(go, 2600);
}
let toastT;
function toast(text, act, fn) {
  const t = $('#toast'); t.innerHTML = `<span>${esc(text)}</span>${act ? `<button type="button">${esc(act)}</button>` : ''}`; t.classList.add('on');
  if (act) $('button', t).onclick = () => { t.classList.remove('on'); fn(); };
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 6000);
}
const icoBtn = (id, i, label, cls = '') => `<button type="button" class="ico ${cls}" id="${id}" aria-label="${esc(label)}" data-tip="${esc(label)}">${icon(i)}</button>`;

function tween(ms, step, done) {
  if (quiet() || document.hidden) { step(1); done && done(); return; }
  const t0 = performance.now(); let over = false;
  const f = t => { if (over) return; const k = clamp((t - t0) / ms, 0, 1); step(1 - Math.pow(1 - k, 3)); if (k < 1) requestAnimationFrame(f); else { over = true; done && done(); } };
  requestAnimationFrame(f);
  setTimeout(() => { if (!over) { over = true; step(1); done && done(); } }, ms + 250);   // background tabs pause rAF
}

const tip = $('#tip');
function showTip(e, html) {
  tip.innerHTML = html; tip.classList.add('on');
  const p = e.touches ? e.touches[0] : e, w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.transform = `translate(${clamp(p.clientX + 14, 8, innerWidth - w - 8)}px,${p.clientY + h + 24 > innerHeight ? p.clientY - h - 12 : p.clientY + 16}px)`;
}
const hideTip = () => tip.classList.remove('on');
// Any element with data-tip gets the same tooltip, by mouse or keyboard.
document.addEventListener('pointermove', e => { const t = e.target.closest?.('[data-tip]'); if (t) showTip(e, t.dataset.tip); else if (!e.target.closest?.('[data-live]')) hideTip(); });
document.addEventListener('focusin', e => { const t = e.target.closest?.('[data-tip]'); if (t) { const b = t.getBoundingClientRect(); showTip({ clientX: b.left, clientY: b.bottom }, t.dataset.tip); } else hideTip(); });

function seg(id, options, value, label) {
  return `<div class="seg" role="group" aria-label="${label}" data-seg="${id}">${options.map(([k, t]) => `<button type="button" data-v="${k}" aria-pressed="${k === value}">${t}</button>`).join('')}</div>`;
}
function onSeg(root, id, fn) {
  $(`[data-seg="${id}"]`, root).addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    $$('button', b.parentNode).forEach(x => x.setAttribute('aria-pressed', x === b)); fn(b.dataset.v);
  });
}
function csv(name, head, rows) {
  const q = v => /[",\n]/.test(v = String(v ?? '')) ? `"${v.replace(/"/g, '""')}"` : v;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + [head, ...rows].map(r => r.map(q).join(',')).join('\n')], { type: 'text/csv' }));
  a.download = name; a.click(); URL.revokeObjectURL(a.href);
}
const ticks = (lo, hi, n = 5) => {
  const raw = (hi - lo) / n || 1, p = Math.pow(10, Math.floor(Math.log10(raw))), s = [1, 2, 2.5, 5, 10].find(k => k * p >= raw) * p, out = [];
  for (let v = Math.ceil(lo / s) * s; v <= hi + 1e-9; v += s) out.push(+v.toFixed(10));
  return out;
};
const path = pts => { let d = '', pen = 0; for (const p of pts) { if (p == null || p[1] == null) { pen = 0; continue; } d += `${pen ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`; pen = 1; } return d; };

// Same curve for neighbouring layers, so stacked shapes never gap.
const bump = pts => pts.map((p, i) => i ? `C${((pts[i - 1][0] + p[0]) / 2).toFixed(1)} ${pts[i - 1][1].toFixed(1)} ${((pts[i - 1][0] + p[0]) / 2).toFixed(1)} ${p[1].toFixed(1)} ${p[0].toFixed(1)} ${p[1].toFixed(1)}` : `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('');
// Push label centres apart until each has room, keeping their order.
function relax(y, gap, lo, hi) {
  const o = [...y], g = typeof gap === 'function' ? gap : () => gap;
  for (let n = 0; n < 60; n++) {
    let moved = false;
    for (let i = 1; i < o.length; i++) { const d = g(i) - (o[i] - o[i - 1]); if (d > .2) { o[i - 1] -= d / 2; o[i] += d / 2; moved = true; } }
    if (o.length) { if (o[0] < lo) { o[0] = lo; moved = true; } if (o.at(-1) > hi) { o[o.length - 1] = hi; moved = true; } }
    if (!moved) break;
  }
  return o;
}

// ------------------------------------------------------------ price history --
// India index: monthly from 2017-01. World prices: weekly, twins stored once.
const mIdx = s => { const [y, m] = s.split('-'); return y * 12 + (m - 1); };
const weekDate = i => new Date(Date.parse(M.hist.end) - 7 * 864e5 * (M.hist.n - 1 - i));
function worldRupee(c) {
  let a = M.hist.px[c]; if (typeof a === 'string') a = M.hist.px[a];
  if (!a) return null;
  const w = M.markets[c].world, f = w.ccy === 'EUR' ? M.hist.eur : M.hist.usd;
  return a.map((v, i) => v == null ? null : { t: +weekDate(i), v: v * f[i] * w.k });
}
function indiaSeries(c) {
  const a = M.hist.india[c]; if (!a) return null; const m0 = mIdx(M.hist.im0);
  return a.map((v, i) => ({ t: Date.UTC(Math.floor((m0 + i) / 12), (m0 + i) % 12, 15), v }));
}
const FY0 = Date.UTC(2025, 3, 1), FY1 = Date.UTC(2026, 2, 31);
// What each input cost, month by month since April 2025, against the FY26 average.
// The last step is today's figure, the same one used everywhere else on the site.
let STEPS = null;
function steps() {
  if (STEPS) return STEPS;
  const a = mIdx('2025-04'), b = mIdx(M.hist.im0) + Object.values(M.hist.india)[0].length - 1, f = {}, months = [];
  for (let m = a; m <= b; m++) months.push(`${MON[m % 12]} ${Math.floor(m / 12)}`);
  for (const c in M.markets) {
    const k = M.markets[c]; if (!k.kind || k.vs_fy == null) continue;
    const s = rebase((k.kind === 'india' ? indiaSeries(c) : worldRupee(c)) || []).filter(Boolean), out = [];
    for (let m = a; m <= b; m++) { const p = s.filter(q => { const d = new Date(q.t); return d.getUTCFullYear() * 12 + d.getUTCMonth() === m; }); out.push(p.length ? sum(p, q => q.v) / p.length / 100 : out.at(-1) ?? 1); }
    out.push(1 + k.vs_fy); f[c] = out;
  }
  return STEPS = { months: [...months, 'Now'], n: months.length + 1, f, at: (c, t) => { const q = f[c]; if (!q) return 1; const i = Math.min(q.length - 2, Math.floor(t)), z = t - i; return q[i] + (q[i + 1] - q[i]) * z; } };
}
function rebase(s) { const f = s.filter(p => p && p.t >= FY0 && p.t <= FY1), b = sum(f, p => p.v) / f.length; return s.map(p => p && { t: p.t, v: p.v / b * 100 }); }

// ------------------------------------------------------- ranking (reused) --
// Rows keep their identity between updates, so a change of question slides them.
function ranking(el, opts) {
  const rows = new Map(), H = 38;
  el.classList.add('rank');
  el.innerHTML = '<div class="zero"></div>';
  const lab = innerWidth < 860 ? 126 : 224;
  return (data, fmt) => {
    const lo = Math.min(0, ...data.map(d => d.v)), hi = Math.max(0, ...data.map(d => d.v)), W = el.clientWidth - lab, pad = innerWidth < 860 ? 74 : 104;
    const left = lo < 0 ? pad : 0, k = (W - left - pad) / ((hi - lo) || 1), x0 = left - lo * k;
    el.style.height = data.length * H + 'px';
    $('.zero', el).style.left = lab + x0 + 'px';
    const seen = new Set();
    data.forEach((d, i) => {
      seen.add(d.id);
      let r = rows.get(d.id);
      if (!r) {
        r = document.createElement('a'); r.href = d.href; r.style.opacity = 0; r.style.transform = `translateY(${(i + 2) * H}px)`;
        r.innerHTML = `<span class="nm">${esc(d.name)}</span><span class="tr"><i class="fill" style="left:${x0}px;width:0"></i><span class="val"></span></span>`;
        el.appendChild(r); rows.set(d.id, r); r.offsetWidth;
      }
      r.classList.toggle('neg', d.v < 0); r.dataset.tip = d.tip || '';
      r.style.opacity = 1; r.style.transform = `translateY(${i * H}px)`;
      const w = Math.max(1.5, Math.abs(d.v) * k), f = $('.fill', r), v = $('.val', r);
      f.style.width = w + 'px'; f.style.left = (d.v < 0 ? x0 - w : x0) + 'px';
      v.textContent = fmt(d.v); v.style.left = d.v < 0 ? x0 - w - 8 - v.offsetWidth + 'px' : x0 + w + 8 + 'px';
    });
    for (const [id, r] of rows) if (!seen.has(id)) { r.style.opacity = 0; rows.delete(id); setTimeout(() => r.remove(), 400); }
  };
}

// -------------------------------------------------------------- line chart --
// series: [{pts:[{t,v}], color, width, name, dash}], fan: [[p5..p95] by month], from last point
function lineChart(el, { series, fan, from, unit = '', h = 380, bands = [], onBand, onBrush, fmt = v => num(v, 0) }) {
  const W = el.clientWidth || 800, m = { l: 54, r: fan ? 14 : 20, t: 14, b: 28 }, last = Math.max(...series.map(s => s.pts.at(-1).t));
  const t0 = Math.max(from || 0, Math.min(...series.map(s => (s.pts.find(p => p) || {}).t || 1e15))), t1 = fan ? Date.UTC(new Date(last).getUTCFullYear(), new Date(last).getUTCMonth() + 12, 15) : last;
  const inR = series.map(s => s.pts.filter(p => p && p.t >= t0)), base = series[0].pts.at(-1).v;
  let lo = Math.min(...inR.flat().map(p => p.v)), hi = Math.max(...inR.flat().map(p => p.v));
  if (fan) { lo = Math.min(lo, ...fan.map(f => base * f[0])); hi = Math.max(hi, Math.min(base * Math.max(...fan.map(f => f[4])), hi * 2.4)); }
  const pad = (hi - lo) * .07; lo = Math.max(0, lo - pad); hi += pad;
  const x = t => m.l + (t - t0) / (t1 - t0) * (W - m.l - m.r), y = v => m.t + (hi - v) / (hi - lo) * (h - m.t - m.b);
  const y0 = new Date(t0).getUTCFullYear(), y1 = new Date(t1).getUTCFullYear(), step = Math.ceil((y1 - y0 + 1) / (W / 80));
  let g = ticks(lo, hi).map(v => `<line class="grid" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`).join('');
  for (let a = y0; a <= y1; a += step) { const t = Date.UTC(a, 0, 1); if (t >= t0 && t <= t1) g += `<text class="ax" x="${x(t)}" y="${h - 8}">${a}</text><line class="grid" x1="${x(t)}" x2="${x(t)}" y1="${h - m.b}" y2="${h - m.b + 5}"/>`; }
  g += bands.filter(b => b.t1 > t0).map(b => `<rect class="bandr" data-b="${b.id}" x="${x(b.t0)}" y="${m.t}" width="${Math.max(5, x(b.t1) - x(b.t0))}" height="${h - m.t - m.b}" fill="var(--none)" opacity="${b.on ? .34 : .13}" style="cursor:pointer" data-tip="<b>${b.name}</b>${day(b.from)} to ${day(b.to)}"/>`).join('');
  if (fan) {
    const tm = i => last + (t1 - last) * (i + 1) / 12, up = (a, b) => `M${x(last)} ${y(base)}` + fan.map((f, i) => `L${x(tm(i))} ${y(clamp(base * f[b], lo, hi))}`).join('') + [...fan].map((f, i) => [f, i]).reverse().map(([f, i]) => `L${x(tm(i))} ${y(base * f[a])}`).join('') + 'Z';
    g += `<path d="${up(0, 4)}" fill="var(--band)"/><path d="${up(1, 3)}" fill="var(--band)"/><line x1="${x(last)}" x2="${x(last)}" y1="${m.t}" y2="${h - m.b}" stroke="var(--line2)" stroke-dasharray="2 4"/><text class="ax" ${x(t1) - x(last) > 60 ? `x="${x(last) + 7}"` : `x="${W - 1}" text-anchor="end"`} y="${m.t + 11}">${x(t1) - x(last) > 100 ? 'next 12 months' : 'next year'}</text>`;
  }
  g += series.map((s, i) => `<path class="ln" d="${path(inR[i].map(p => [x(p.t), y(p.v)]))}" fill="none" stroke="${s.color}" stroke-width="${s.width || 2}" stroke-linejoin="round"/>`).join('');
  el.innerHTML = `<svg viewBox="0 0 ${W} ${h}" width="100%" height="${h}" role="img" aria-label="${series.map(s => s.name).join(' and ')} over time" data-live>${g}<g class="hov" style="display:none"><line y1="${m.t}" y2="${h - m.b}" stroke="var(--ink3)"/>${series.map(s => `<circle r="4.5" fill="${s.color}" stroke="var(--panel)" stroke-width="2"/>`).join('')}</g></svg>`;
  const svg = $('svg', el), hov = $('.hov', el);
  if (!quiet() && !document.hidden) $$('.ln', el).forEach(p => { const L = p.getTotalLength(); p.style.strokeDasharray = L; p.style.strokeDashoffset = L; p.getBoundingClientRect(); p.style.transition = 'stroke-dashoffset .9s ease-out'; p.style.strokeDashoffset = 0; setTimeout(() => { p.style.strokeDasharray = 'none'; }, 1000); });
  svg.addEventListener('pointermove', e => {
    if (e.target.classList.contains('bandr')) { hov.style.display = 'none'; return; }
    const b = svg.getBoundingClientRect(), t = t0 + ((e.clientX - b.left) * W / b.width - m.l) / (W - m.l - m.r) * (t1 - t0);
    if (t < t0 || t > last) { hov.style.display = 'none'; hideTip(); return; }
    const near = inR.map(s => s.reduce((a, p) => Math.abs(p.t - t) < Math.abs(a.t - t) ? p : a, s[0]));
    hov.style.display = ''; $('line', hov).setAttribute('x1', x(near[0].t)); $('line', hov).setAttribute('x2', x(near[0].t));
    $$('circle', hov).forEach((c, i) => { c.setAttribute('cx', x(near[i].t)); c.setAttribute('cy', y(near[i].v)); });
    const d = new Date(near[0].t);
    showTip(e, `<b>${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}</b>` + series.map((s, i) => `${s.name}: ${fmt(near[i].v)}${unit}`).join('<br>'));
  });
  svg.addEventListener('pointerleave', () => { hov.style.display = 'none'; hideTip(); });
  if (onBrush) {                                   // drag across the chart to pick a period
    const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect'), X = e => clamp((e.clientX - svg.getBoundingClientRect().left) * W / svg.getBoundingClientRect().width, m.l, W - m.r); let s0 = null;
    r.setAttribute('y', m.t); r.setAttribute('height', h - m.t - m.b); r.setAttribute('class', 'brush'); r.style.display = 'none'; svg.appendChild(r); svg.style.touchAction = 'pan-y'; svg.style.cursor = 'crosshair';
    const T = px => new Date(t0 + (px - m.l) / (W - m.l - m.r) * (t1 - t0)).toISOString().slice(0, 10);
    svg.addEventListener('pointerdown', e => { s0 = X(e); r.style.display = ''; r.setAttribute('x', s0); r.setAttribute('width', 0); });
    svg.addEventListener('pointermove', e => { if (s0 == null) return; const a = X(e); r.setAttribute('x', Math.min(a, s0)); r.setAttribute('width', Math.abs(a - s0)); if (Math.abs(a - s0) > 8 && !svg.hasPointerCapture(e.pointerId)) svg.setPointerCapture(e.pointerId); });
    svg.addEventListener('pointerup', e => { if (s0 == null) return; const a = X(e), z = s0; s0 = null; r.style.display = 'none'; if (Math.abs(a - z) > 8) { svg.dataset.dragged = 1; setTimeout(() => delete svg.dataset.dragged, 0); onBrush(T(Math.min(a, z)), T(Math.max(a, z))); } });
    svg.addEventListener('pointercancel', () => { s0 = null; r.style.display = 'none'; });
  }
  if (onBand) $$('.bandr', el).forEach(r => r.addEventListener('click', () => { if (!svg.dataset.dragged) onBand(r.dataset.b); }));
}
