// ----------------------------------------------------------------- overview --
const SHORT = { works: 'has a hedge that works', partly: 'is partly hedgeable', barely: 'has a hedge that barely helps', untested: 'has a contract we cannot test', none: 'has no contract at all' };
const payers = () => M.companies.filter(c => c.year && bears(c));     // the companies behind the headline
const lostShare = c => { const h = M.hedge[c]; return h.how === 'measured' ? clamp(1 - h.oos, 0, 1) : h.how === 'index' ? 0 : h.status === 'none' ? 1 : 0; };

// Sector, input and hedge verdict for a set of companies. Values are yearly spend at FY26 prices.
function flowData(list, max = 12) {
  const com = {}, grp = {}, link = {};
  for (const c of list) for (const i of c.inputs || []) {
    com[i.c] = (com[i.c] || 0) + i.spend; grp[c.group] = (grp[c.group] || 0) + i.spend;
    (link[c.group] ||= {})[i.c] = (link[c.group][i.c] || 0) + i.spend;
  }
  const top = Object.entries(com).sort((a, b) => b[1] - a[1]), st = c => M.hedge[c].status, keep = new Set(top.slice(0, max).map(x => x[0]));
  for (const s of ORDER) { const rest = top.filter(([c]) => !keep.has(c) && st(c) === s); if (rest.length === 1) keep.add(rest[0][0]); }   // never fold a single input
  const mid = {};
  for (const [c] of top) { const id = keep.has(c) ? c : 'other-' + st(c); (mid[id] ||= { id, st: st(c), list: [] }).list.push(c); }
  Object.values(mid).forEach(m => { m.n = keep.has(m.id) ? nm(m.id) : `${m.list.length} other inputs`; m.v = sum(m.list, c => com[c]); m.lost = sum(m.list, c => com[c] * lostShare(c)) / m.v; });
  return { com, grp, link, total: sum(top, x => x[1]), groups: Object.entries(grp).sort((a, b) => b[1] - a[1]).map(x => x[0]),
    mid: Object.values(mid).sort((a, b) => ORDER.indexOf(a.st) - ORDER.indexOf(b.st) || a.id.startsWith('other') - b.id.startsWith('other') || b.v - a.v) };
}

// The river. Returns { at(t), stop() }: t is a step in steps(), and the ribbons take the
// width of what the same purchases cost at that month's prices.
function river(el, list, { h, t = steps().n - 1 } = {}) {
  const T = steps(), W = el.clientWidth, tall = W < 700, D = flowData(list), H = h || (tall ? 330 : 540);
  const cost = (c, x) => D.com[c] * T.at(c, x), peak = Math.max(...Array.from({ length: T.n }, (_, i) => sum(Object.keys(D.com), c => cost(c, i))));
  el.classList.add('river'); el.style.height = H + 'px'; el.innerHTML = '';
  const S = stream(el, W, H, tall), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('width', W); svg.setAttribute('height', H); svg.setAttribute('role', 'img'); el.appendChild(svg);
  const used = ORDER.filter(s => D.mid.some(m => m.st === s)), when = () => T.months[Math.round(now)] === 'Now' ? "today's prices" : T.months[Math.round(now)] + ' prices'; let now = t;
  const legs = []; let api;

  if (tall) {                         // phones: one stream that splits into the verdicts
    const flows = D.mid.map(m => ({ m, st: m.st, lost: m.lost, c: m.id }));
    legs.push(...flows);
    svg.innerHTML = `<text class="src" x="0" y="13"></text>` + used.map(s => `<g class="nd" data-s="${s}"><text class="big" text-anchor="middle" y="${H - 40}"></text><text class="sm" text-anchor="middle" y="${H - 22}">${{ works: 'hedge', partly: 'partial', barely: 'barely', untested: 'untested', none: 'no' }[s]}</text><text class="sm" text-anchor="middle" y="${H - 7}">${{ works: 'works', partly: 'hedge', barely: 'helps', untested: 'contract', none: 'contract' }[s]}</text></g>`).join('');
    const lay = x => {
      const tot = sum(D.mid, m => sum(m.list, c => cost(c, x))), w = m => sum(m.list, c => cost(c, x)), k0 = W * .96 / peak, gap = 10, k1 = (W - gap * (used.length - 1)) / peak; let a = (W - tot * k0) / 2, b = (W - tot * k1 - gap * (used.length - 1)) / 2, prev = null; const mid = {};
      flows.forEach(f => { const v = w(f.m); if (prev && prev !== f.st) b += gap; prev = f.st; f.a = [22, a, v * k0]; f.b = [H - 66, b, v * k1]; a += v * k0; b += v * k1; (mid[f.st] ||= [f.b[1], 0])[1] = b; f.v = v; });
      const cs = relax(used.map(s => (mid[s][0] + mid[s][1]) / 2), 58, 26, W - 28);
      const rs = shares(used.map(s => sum(flows.filter(f => f.st === s), f => f.v)));
      used.forEach((s, i) => { const g = $(`[data-s="${s}"]`, svg); g.setAttribute('transform', `translate(${cs[i].toFixed(1)} 0)`); $('.big', g).textContent = '₹' + rs[i]; });
      $('.src', svg).textContent = `Every ₹100 spent, at ${when()}`;
    };
    api = lay;
  } else {
    const x0 = 204, x2 = W - (W < 1000 ? 212 : 232), x1 = (x0 + x2) / 2,          // side room fits the longest labels
      nG = D.groups.length, nC = D.mid.length, room = H - 8, k = room * .6 / peak;
    const second = Object.fromEntries(D.mid.map(m => [m.id, { st: m.st, lost: m.lost, c: m.id, m, fed: true }])), firstL = [];
    for (const m of D.mid) for (const g of D.groups) { const cs = m.list.filter(c => D.link[g][c]); if (cs.length) firstL.push({ g, c: m.id, st: m.st, lost: m.lost, next: second[m.id], cs, m }); }
    legs.push(...firstL, ...Object.values(second));
    const T2 = (g, m) => sum(m.list, c => (D.link[g][c] || 0));
    svg.innerHTML = D.groups.map(g => `<g class="nd" data-g="${esc(g)}"><rect class="bar" x="${x0 - 4}" width="4" fill="var(--ink)" rx="1"/><rect class="pad" x="0" width="${x0}"/><text text-anchor="end" x="${x0 - 14}">${esc(g)}</text></g>`).join('')
      + D.mid.map(m => `<g class="nd" data-c="${m.id}"><rect class="bar" x="${x1 - 2}" width="4" fill="var(--${m.st})" rx="1"/><rect class="pad" x="${x1 - 6}" width="170"/><text class="hal" x="${x1 + 10}">${esc(m.n)}<tspan class="ch" dx="6"></tspan></text></g>`).join('')
      + used.map(s => `<g class="nd" data-s="${s}">${s === 'none' ? '' : `<rect class="bar" x="${x2 - 2}" width="4" fill="var(--${s})" rx="1" opacity="${s === 'barely' ? .35 : 1}"/>`}<rect class="pad" x="${x2}" width="${W - x2}"/><text class="big" x="${x2 + 16}"></text><text class="sm" x="${x2 + 16}">${SHORT[s]}</text></g>`).join('');
    const el3 = q => $$('g.nd', svg).filter(g => q in g.dataset), gs = el3('g'), cs = el3('c'), ss = el3('s');
    const gG = nG > 1 ? (room - peak * k) / (nG - 1) : 0, gC = (room - peak * k) / Math.max(1, nC - 1 + 2.2 * (used.length - 1));
    const put = (g, y, h, ly) => { const b = $('.bar', g), p = $('.pad', g); if (b) { b.setAttribute('y', y); b.setAttribute('height', Math.max(1.5, h)); } p.setAttribute('y', Math.min(y, ly - 11)); p.setAttribute('height', Math.max(22, h)); $$('text', g).forEach(x => x.setAttribute('y', ly + (x.classList.contains('big') ? -1 : x.classList.contains('sm') ? 17 : 4.5))); };
    api = x => {
      const v = c => cost(c, x) / D.com[c], tot = sum(Object.keys(D.com), c => cost(c, x)), G = {}, C = {};
      let y = (H - tot * k - gG * (nG - 1)) / 2;
      D.groups.forEach(g => { const s = sum(Object.entries(D.link[g]), ([c, q]) => q * v(c)); G[g] = { y, h: s * k, u: y, v: s }; y += s * k + gG; });
      y = (H - tot * k - gC * (nC - 1 + 2.2 * (used.length - 1))) / 2; let prev = null;
      D.mid.forEach(m => { if (prev && prev !== m.st) y += gC * 2.2; prev = m.st; const s = sum(m.list, c => cost(c, x)); C[m.id] = { y, h: s * k, u: y, v: s, ch: s / m.v - 1 }; y += s * k + gC; });
      for (const l of firstL) { const q = sum(l.cs, c => D.link[l.g][c] * v(c)), h = q * k; l.v = q; l.a = [x0, G[l.g].u, h]; l.b = [x1, C[l.c].u, h]; G[l.g].u += h; C[l.c].u += h; }
      const SS = {};
      used.forEach(s => { const mine = D.mid.filter(m => m.st === s).map(m => C[m.id]), a = mine[0].y, b = mine.at(-1).y + mine.at(-1).h, h = sum(mine, q => q.h); SS[s] = { y: (a + b) / 2 - h / 2, h, u: (a + b) / 2 - h / 2, v: sum(mine, q => q.v) }; });
      D.mid.forEach(m => { const l = second[m.id], q = C[m.id], s = SS[m.st]; l.v = q.v; l.a = [x1, q.y, q.h]; l.b = [x2, s.u, q.h]; s.u += q.h; });
      const mid = q => q.y + q.h / 2, lg = relax(D.groups.map(g => mid(G[g])), 19, 9, H - 9), lc = relax(D.mid.map(m => mid(C[m.id])), 18, 9, H - 9), ls = relax(used.map(s => mid(SS[s])), 58, 24, H - 24);
      D.groups.forEach((g, i) => put(gs[i], G[g].y, G[g].h, lg[i])); D.mid.forEach((m, i) => { put(cs[i], C[m.id].y, C[m.id].h, lc[i]); const ch = $('.ch', cs[i]), p = m.list.some(c => T.f[c]); ch.textContent = p ? pct(C[m.id].ch, 1, 0) : ''; ch.style.fill = C[m.id].ch >= 0 ? 'var(--up)' : 'var(--down)'; });
      const rs = shares(used.map(s => SS[s].v)); used.forEach((s, i) => { put(ss[i], SS[s].y, SS[s].h, ls[i]); $('.big', ss[i]).textContent = `₹${rs[i]}`; });
    };
  }
  const at = x => { now = x; api(x); svg.setAttribute('aria-label', `Yearly input spend at ${when()}: ${shares(used.map(s => sum(legs.filter(l => !l.next && l.st === s), l => l.v))).map((v, i) => `₹${v} of every ₹100 ${SHORT[used[i]]}`).join(', ')}`); };
  at(t); S.set(legs);

  // Hover or tap any ribbon or label to isolate it.
  let held = '';
  const isolate = k => { if (k === held) return; held = k; const [a, b, c] = k.split('|'); S.focus(!k ? null : a === 'l' ? l => (l.c === c && (!l.g || l.g === b)) : a === 'g' ? l => (l.g ? l.g === b : firstHas(b, l.c)) : a === 'c' ? l => l.c === b : l => l.st === b); $$('g.nd', svg).forEach(g => g.classList.toggle('dim', !!k && !(a === 'g' ? g.dataset.g === b || firstHas(b, g.dataset.c) : a === 's' ? g.dataset.s === b || (g.dataset.c && D.mid.find(m => m.id === g.dataset.c).st === b) : g.dataset.c === (a === 'c' ? b : c) || g.dataset.g === (a === 'l' ? b : '-') || (a === 'c' && firstHas(g.dataset.g, b))))); };
  const firstHas = (g, c) => g && c && legs.some(l => l.g === g && l.c === c);
  const say = (v, title, more = '') => `<b>${esc(title)}</b>${cr(v)} a year at ${when()}${more}`;
  el.addEventListener('pointermove', e => {
    const n = e.target.closest('g.nd'), b = el.getBoundingClientRect(), hit = n ? null : S.hit(e.clientX - b.left, e.clientY - b.top);
    if (n) {
      const { g, c, s } = n.dataset; isolate(g ? 'g|' + g : c ? 'c|' + c : 's|' + s);
      if (g) showTip(e, say(sum(legs.filter(l => l.g === g), l => l.v), g));
      else if (c) { const m = D.mid.find(q => q.id === c), hd = M.hedge[m.list[0]]; showTip(e, say(sum(legs.filter(l => !l.next && l.c === c), l => l.v), m.n, `<br>${STATUS[m.st].t}${m.list.length === 1 && hd.name ? ': ' + hd.name : ''}${hd.how === 'measured' && m.list.length === 1 ? `. It left ${pct(clamp(1 - hd.oos, 0, 1), 0, 0)} of the price variance` : ''}${m.list.length > 1 ? `. ${m.list.slice(0, 7).map(nm).join(', ')}` : ''}`)); }
      else showTip(e, say(sum(legs.filter(l => !l.next && l.st === s), l => l.v), STATUS[s].t, `<br>${STATUS[s].d}`));
    } else if (hit) { isolate(`l|${hit.g || ''}|${hit.c}`); showTip(e, say(hit.v, hit.g ? `${hit.g}: ${lower(hit.m.n)}` : hit.m.n)); }
    else { isolate(''); hideTip(); }
  });
  el.addEventListener('pointerleave', () => { isolate(''); hideTip(); });
  el.addEventListener('click', e => { const c = e.target.closest('g.nd')?.dataset.c; if (c && !c.startsWith('other')) location.hash = '#/market/' + c; });
  el.dataset.live = '';
  return { at(x) { at(x); S.paint(); }, wake: S.wake, stop: S.stop };
}

// Extra yearly cost of the same purchases at each month's prices. It doubles as the slider.
function timeline(el, list, onMove) {
  const T = steps(), n = T.n, val = Array.from({ length: n }, (_, i) => sum(list, c => sum(c.inputs, x => x.priced ? x.spend * (T.at(x.c, i) - 1) : 0))), hi = Math.max(...val, 0), lo = Math.min(...val, 0);
  el.innerHTML = `<button type="button" class="btn play" aria-label="Replay from April 2025">${icon('play')}<span>Replay</span></button>
    <div class="say" aria-live="off"><b></b><span></span></div>
    <div class="track"><svg aria-hidden="true"></svg><input type="range" min="0" max="${n - 1}" step="0.01" value="${n - 1}" aria-label="Month"></div>`;
  const svg = $('.track svg', el), inp = $('input', el), W = $('.track', el).clientWidth, H = 54, y = v => 4 + (hi - v) / ((hi - lo) || 1) * (H - 8), x = i => 10 + i / (n - 1) * (W - 20), bw = Math.max(3, (W - 20) / (n - 1) * .62);
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('height', H); svg.setAttribute('width', W);
  svg.innerHTML = `<line x1="4" x2="${W - 4}" y1="${y(0)}" y2="${y(0)}" stroke="var(--line2)"/>` + val.map((v, i) => `<rect x="${x(i) - bw / 2}" width="${bw}" y="${Math.min(y(0), y(v))}" height="${Math.max(1.5, Math.abs(y(v) - y(0)))}" rx="1.5" fill="var(--${v >= 0 ? 'up' : 'down'})"/>`).join('');
  const bars = $$('rect', svg); let run = 0;
  const show = t => {
    t = clamp(t, 0, n - 1); const i = Math.round(t), a = Math.floor(t), v = val[a] + ((val[a + 1] ?? val[a]) - val[a]) * (t - a);
    $('.say b', el).textContent = `${cr(v, 1)} a year`; $('.say b', el).className = v >= 0 ? 'up' : 'down'; $('.say span', el).textContent = `${T.months[i] === 'Now' ? 'Today' : T.months[i]}, against ${M.fy} prices`;
    inp.value = t; inp.setAttribute('aria-valuetext', `${T.months[i]}: ${cr(val[i], 1)} a year against ${M.fy}`); bars.forEach((b, j) => b.setAttribute('opacity', j <= t + .5 ? 1 : .28)); onMove(t);
  };
  const btn = $('.play', el), label = p => { btn.innerHTML = icon(p ? 'pause' : 'play') + `<span>${p ? 'Pause' : 'Replay'}</span>`; btn.setAttribute('aria-label', p ? 'Pause the replay' : 'Replay from April 2025'); };
  const stop = () => { run = 0; label(false); };
  const play = () => {
    const me = run = Math.random(), from = +inp.value >= n - 1.01 ? 0 : +inp.value, t0 = performance.now(), ms = (n - 1 - from) * 300; label(true);
    const f = t => { if (run !== me || !el.isConnected) return; const k = clamp((t - t0) / ms, 0, 1); show(from + (n - 1 - from) * k); k < 1 ? requestAnimationFrame(f) : stop(); };
    requestAnimationFrame(f);
  };
  btn.onclick = () => run ? stop() : still ? show(0) : play();
  inp.addEventListener('input', () => { stop(); show(+inp.value); }); inp.addEventListener('change', () => show(Math.round(+inp.value)));
  show(n - 1);
  const paper = () => { if (!el.isConnected) removeEventListener('beforeprint', paper); else if (run) { stop(); show(n - 1); } }; addEventListener('beforeprint', paper);   // print today, not a frame of the replay
  return { play, stop, values: val };
}

// Which inputs made the bill grow, month by month. Layers keep one colour: their hedge verdict.
function drivers(el, list, H = 400) {
  const T = steps(), W = el.clientWidth, add = {}, small = W < 620;
  list.forEach(c => c.inputs.forEach(i => { if (i.priced) add[i.c] = (add[i.c] || 0) + i.spend; }));
  const size = c => Math.max(...T.f[c].map(v => Math.abs(v - 1))) * add[c], rank = Object.keys(add).filter(c => T.f[c]).sort((a, b) => size(b) - size(a)), top = rank.slice(0, 8), rest = rank.slice(8);
  const L = top.map(c => ({ c, n: nm(c), st: M.hedge[c].status, v: T.f[c].map(f => add[c] * (f - 1)) })).sort((a, b) => b.v.at(-1) - a.v.at(-1));
  if (rest.length) L.push({ n: `${rest.length} others`, st: 'untested', v: Array.from({ length: T.n }, (_, i) => sum(rest, c => add[c] * (T.f[c][i] - 1))) });
  const N = T.n, up = Array(N).fill(0), dn = Array(N).fill(0);
  L.forEach(l => { l.p = l.v.map((v, i) => { const a = up[i]; up[i] += Math.max(0, v); return [a, up[i]]; }); });
  [...L].reverse().forEach(l => { l.q = l.v.map((v, i) => { const a = dn[i]; dn[i] += Math.min(0, v); return [a, dn[i]]; }); });
  const hi = Math.max(...up) * 1.04, lo = Math.min(...dn) * 1.08, m = { l: small ? 8 : 74, r: small ? 8 : 178, t: 10, b: 26 }, x = i => m.l + i / (N - 1) * (W - m.l - m.r), y = v => m.t + (hi - v) / (hi - lo) * (H - m.t - m.b);
  const area = r => 'M' + bump(r.map((v, i) => [x(i), y(v[1])])) + 'L' + bump(r.map((v, i) => [x(i), y(v[0])]).reverse()) + 'Z';
  const lab = L.map(l => { const e = l.v.at(-1) >= 0 ? l.p.at(-1) : l.q.at(-1); return y((e[0] + e[1]) / 2); }), ord = lab.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]), sp = relax(ord.map(o => o[0]), 19, m.t + 8, H - m.b); ord.forEach((o, k) => lab[o[1]] = sp[k]);
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="Extra yearly cost by input since April 2025. Largest today: ${L.slice(0, 3).map(l => l.n).join(', ')}" data-live>
    ${small ? '' : ticks(lo, hi, 5).map(v => `<line class="grid" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end">${v ? cr(v, 1).replace(' lakh cr', ' L cr') : '₹0'}</text>`).join('')}
    ${L.map((l, i) => `<g class="lay" data-i="${i}"><path d="${area(l.p)}${area(l.q)}" fill="var(--${l.st})" ${l.c ? '' : 'opacity=".55"'} stroke="var(--panel)" stroke-width="1.4" stroke-linejoin="round"/></g>`).join('')}
    <line x1="${m.l}" x2="${W - m.r}" y1="${y(0)}" y2="${y(0)}" stroke="var(--ink)" stroke-width="1"/>
    ${T.months.map((t, i) => (small ? i % 5 === 0 : i % 3 === 0) && x(N - 1) - x(i) > 64 ? `<text class="ax" x="${x(i)}" y="${H - 7}" text-anchor="${i ? 'middle' : 'start'}">${t.replace(' 20', ' ’')}</text>` : '').join('')}<text class="ax" x="${x(N - 1)}" y="${H - 7}" text-anchor="end">Now</text>
    ${small ? '' : L.map((l, i) => `<g class="ll" data-i="${i}"><rect x="${W - m.r + 6}" y="${lab[i] - 6}" width="11" height="11" rx="2" fill="var(--${l.st})" ${l.c ? '' : 'opacity=".55"'}/><text x="${W - m.r + 24}" y="${lab[i] + 4}">${esc(l.n)} <tspan class="ch" style="fill:var(--${l.v.at(-1) >= 0 ? 'up' : 'down'})">${cr(l.v.at(-1), 1)}</tspan></text></g>`).join('')}
    <line class="cur" y1="${m.t}" y2="${H - m.b}" stroke="var(--ink)" stroke-width="1" style="display:none"/></svg>${small ? `<div class="key" style="margin-top:10px">${L.slice(0, 6).map(l => `<span><i class="sw s-${l.st}"></i>${esc(l.n)} <b class="${l.v.at(-1) >= 0 ? 'up' : 'down'}">${cr(l.v.at(-1), 1)}</b></span>`).join('')}</div>` : ''}`;
  const svg = $('svg', el), cur = $('.cur', el), on = i => { $$('.lay,.ll', el).forEach(g => g.classList.toggle('dim', i != null && g.dataset.i !== i)); };
  svg.addEventListener('pointermove', e => {
    const b = svg.getBoundingClientRect(), i = clamp(Math.round(((e.clientX - b.left) * W / b.width - m.l) / (W - m.l - m.r) * (N - 1)), 0, N - 1), g = e.target.closest('.lay,.ll'), l = g && L[g.dataset.i];
    on(g ? g.dataset.i : null); cur.style.display = ''; cur.setAttribute('x1', x(i)); cur.setAttribute('x2', x(i));
    showTip(e, `<b>${T.months[i] === 'Now' ? 'Today' : T.months[i]}</b>${l ? `${esc(l.n)}: ${cr(l.v[i], 1)} a year<br>${l.c ? 'Price ' + pct(T.f[l.c][i] - 1, 1) + ' against ' + M.fy : ''}` : `All inputs: ${cr(up[i] + dn[i], 1)} a year`}`);
  });
  svg.addEventListener('pointerleave', () => { on(null); cur.style.display = 'none'; hideTip(); });
  svg.addEventListener('click', e => { const g = e.target.closest('.lay,.ll'), c = g && L[g.dataset.i].c; if (c) location.hash = '#/market/' + c; });
}

function sparkline(c, W = 260, H = 62) {
  const s = rebase(indiaSeries(c) || worldRupee(c)).filter(p => p && p.t >= FY0), lo = Math.min(...s.map(p => p.v), 92), hi = Math.max(...s.map(p => p.v), 108), a = s[0].t, b = s.at(-1).t;
  const x = t => (t - a) / (b - a) * (W - 10) + 3, y = v => 5 + (hi - v) / (hi - lo) * (H - 10), e = s.at(-1), col = e.v >= 100 ? 'var(--up)' : 'var(--down)';
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" aria-hidden="true"><line x1="0" x2="${W}" y1="${y(100)}" y2="${y(100)}" stroke="var(--line2)" stroke-dasharray="2 4"/><path d="${path(s.map(p => [x(p.t), y(p.v)]))}" fill="none" stroke="${col}" stroke-width="2.2" stroke-linejoin="round"/><circle cx="${x(e.t)}" cy="${y(e.v)}" r="4" fill="${col}"/></svg>`;
}
function priceMultiples(list) {
  const eff = {}; list.forEach(c => c.inputs.forEach(i => { if (i.priced) eff[i.c] = (eff[i.c] || 0) + i.spend * M.markets[i.c].vs_fy; }));
  return `<div class="multi">${Object.entries(eff).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 8).map(([c, v]) => `<a href="#/market/${c}"><span class="hd"><span>${nm(c)}</span><span class="${v > 0 ? 'up' : 'down'}">${pct(M.markets[c].vs_fy, 1)}</span></span>${sparkline(c)}<span class="sub">${v > 0 ? 'Adds' : 'Saves'} ${cr(Math.abs(v))} a year</span></a>`).join('')}</div>`;
}
const mover = c => [...c.inputs].filter(i => i.priced).sort((a, b) => Math.abs(b.spend * M.markets[b.c].vs_fy) - Math.abs(a.spend * M.markets[a.c].vs_fy))[0];
function hardest(el, { rows = 12 } = {}) {      // returns (when, unit) => redraw
  const S = payers(), upd = ranking(el);
  return (when, unit) => {
    const v = c => (when === 'now' ? c.bill_now : c.year.p95) / (unit === 'eb' ? c.ebitda : 1), L = S.filter(c => unit === 'cr' || !c.eb_flag).sort((a, b) => v(b) - v(a)).slice(0, rows);
    upd(L.map(c => ({ id: c.id, name: c.name, href: '#/company/' + c.id, v: v(c), tip: `<b>${esc(c.name)}</b>${when === 'now' ? cr(c.bill_now, 1) + ' against last year' : cr(c.year.p95, 1) + ' in a bad year'}<br>${pct(v(c) * (unit === 'eb' ? 1 : 1 / c.ebitda))} of EBITDA<br>Mostly ${lower(nm(mover(c).c))}` })), x => unit === 'eb' ? pct(x) : cr(x));
    return L;
  };
}
function dateList(max = 5) {
  const today = new Date().toISOString().slice(0, 10), ev = M.calendar.filter(e => e.date >= today).slice(0, max);
  return ev.length ? `<div class="dates">${ev.map(e => { const n = Math.ceil((Date.parse(e.date) - Date.now()) / 864e5); return `<article class="${n < 31 ? 'soon' : ''}"><time datetime="${e.date}">${day(e.date)} <span class="mute">${n <= 0 ? 'today' : n === 1 ? 'tomorrow' : n + ' days'}</span></time><b>${e.title}</b><span class="d">${e.why}. <a href="${e.src}" target="_blank" rel="noopener">Source</a></span></article>`; }).join('')}</div>` : '';
}

let opened = false;
function viewOverview(root) {
  const S = payers(), bill = sum(S, c => c.bill_now), D = flowData(S), T = steps(), today = L => sum(L, c => D.com[c] * T.at(c, T.n - 1)), all = Object.keys(D.com), works = shares(Object.keys(SHORT).map(s => today(all.filter(c => M.hedge[c].status === s))))[0], dates = dateList();
  root.innerHTML = `<div class="view">
    <section class="hero"><h1>Indian companies are paying <span class="${bill > 0 ? 'up' : 'down'}">${cr(Math.abs(bill)).replace(/cr$/, 'crore')}</span> ${bill > 0 ? 'more' : 'less'} than last year for the same inputs</h1>
      <p>Only ₹${works} of every ₹100 they now spend has a hedge that has worked.</p>
      <div id="river"></div><div class="time" id="time"></div>
      <div class="under"><p>${S.length} companies whose margins take the hit, at ${M.fy} volumes. Each ${still ? '' : 'moving '}line is the same number of rupees. Lines that fall away are the price risk the best contract has failed to remove.</p>${icoBtn('calm', calm ? 'play' : 'pause', calm ? 'Start the moving lines' : 'Stop the moving lines')}${icoBtn('pinr', 'push-pin', 'Pin to my board')}</div></section>
    <section class="block"><header><div><h2>Who is hit hardest</h2><p id="rankwhy"></p></div><div class="bar">${seg('when', [['now', 'Since last year'], ['bad', 'In a bad year']], 'now', 'Period')}${seg('unit', [['cr', '₹ crore'], ['eb', '% of EBITDA']], 'cr', 'Unit')}${icoBtn('pink', 'push-pin', 'Pin to my board')}</div></header>
      <div class="duo"><div id="rank"></div><aside class="panel peek" id="peek" aria-live="polite"></aside></div></section>
    <section class="block"><header><div><h2>What is driving it</h2><p id="drwhy"></p></div><div class="bar">${seg('dr', [['add', 'Rupees added'], ['px', 'Prices']], 'add', 'View')}${icoBtn('pind', 'push-pin', 'Pin to my board')}</div></header><div id="drv"></div></section>
    ${dates ? `<section class="block"><header><div><h2>Dates that change a cost or a hedge</h2><p>Each one looked up on ${day(M.corrections._meta.checked)}.</p></div></header>${dates}</section>` : ''}
  </div>`;
  const rv = $('#river', root), above = innerWidth > 860 ? clamp(innerHeight - rv.getBoundingClientRect().top - scrollY - 104, 400, 640) : 0;
  const flow = river(rv, S, { h: above }), time = timeline($('#time', root), S, t => flow.at(t));
  if (!opened && !quiet() && !document.hidden) setTimeout(() => { if (rv.isConnected) time.play(); }, 700); opened = true;
  $('#calm', root).onclick = e => { calm = !calm; store.set('rr-calm', calm ? '1' : null); const b = e.currentTarget, w = calm ? 'Start the moving lines' : 'Stop the moving lines'; b.innerHTML = icon(calm ? 'play' : 'pause'); b.dataset.tip = w; b.setAttribute('aria-label', w); flow.wake(); };

  let when = 'now', unit = 'cr'; const upd = hardest($('#rank', root)), peek = peekCard($('#peek', root));
  const go = () => {
    $('#rankwhy', root).textContent = when === 'now' ? `${M.fy} volumes at today's Indian prices, before any hedge or price rise the company has made.` : `Extra cost over the next 12 months on top of today's prices, before any hedge. In testing, costs ended above it about 1 time in ${oneIn()}.`;
    peek(upd(when, unit)[0]);
  };
  onSee($('#rank', root), go); onSeg(root, 'when', v => { when = v; go(); }); onSeg(root, 'unit', v => { unit = v; go(); });
  const look = e => { const a = e.target.closest('.rank a'); if (a) peek(CO[a.hash.split('/').pop()]); }; $('#rank', root).addEventListener('pointerover', look); $('#rank', root).addEventListener('focusin', look);

  const drv = $('#drv', root), show = v => { $('#drwhy', root).textContent = v === 'add' ? `Extra yearly cost at each month's prices, against the ${M.fy} average. Colour is how well the input can be hedged.` : `Price paid in India since April 2025. The dotted line is the ${M.fy} average.`; v === 'add' ? drivers(drv, S) : drv.innerHTML = priceMultiples(S); };
  onSee(drv, () => show('add')); onSeg(root, 'dr', show);
  $('#pinr', root).onclick = () => pin('river', {}); $('#pink', root).onclick = () => pin('rank', { when, unit }); $('#pind', root).onclick = () => pin('drivers', {});
  return () => { flow.stop(); time.stop(); };
}
