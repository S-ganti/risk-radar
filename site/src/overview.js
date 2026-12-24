// ----------------------------------------------------------------- overview --
function flowData(all) {
  const cos = M.companies.filter(c => c.spend && (all || bears(c))), com = {}, grp = {}, link = {};
  for (const c of cos) for (const i of c.inputs) {
    com[i.c] = (com[i.c] || 0) + i.spend; grp[c.group] = (grp[c.group] || 0) + i.spend;
    const k = c.group + '|' + i.c; link[k] = (link[k] || 0) + i.spend;
  }
  const top = Object.entries(com).sort((a, b) => b[1] - a[1]), keep = new Set(top.slice(0, 15).map(x => x[0]));
  const st = c => M.hedge[c].status, id = c => keep.has(c) ? c : 'other-' + st(c), mid = {}, links = {};
  for (const [c, v] of top) { const k = id(c); mid[k] = mid[k] || { id: k, v: 0, st: st(c), n: keep.has(c) ? nm(c) : 'Others', list: [] }; mid[k].v += v; mid[k].list.push(c); }
  for (const [k, v] of Object.entries(link)) { const [g, c] = k.split('|'), kk = g + '|' + id(c); links[kk] = (links[kk] || 0) + v; }
  return { total: sum(top, x => x[1]), n: cos.length, grp, links, mid: Object.values(mid).sort((a, b) => ORDER.indexOf(a.st) - ORDER.indexOf(b.st) || a.id.startsWith('other') - b.id.startsWith('other') || b.v - a.v) };
}
let flowStop = null;
function drawFlow(el, all) {
  flowStop && flowStop();
  const D = flowData(all), W = el.clientWidth, H = 610, nw = 11, x = [212, W * .53, W - 208], gap = 7;
  const groups = Object.entries(D.grp).sort((a, b) => b[1] - a[1]), byS = ORDER.map(s => [s, sum(D.mid.filter(m => m.st === s), m => m.v)]).filter(a => a[1]);
  const room = Math.min(H - gap * (groups.length - 1), H - gap * (D.mid.length - 1) - 16 * (byS.length - 1)), k = room / D.total * .97;
  const place = (rows, val, g) => { let y = (H - sum(rows, r => val(r) * k + g) + g) / 2; return rows.map(r => { const h = Math.max(2, val(r) * k), o = { y, h, r }; y += h + g; return o; }); };
  const G = place(groups, r => r[1], (H - D.total * k) / Math.max(1, groups.length - 1) * .92);
  const spare = H - D.total * k, inner = Math.min(9, spare / (D.mid.length + 14)); let y = 0, prev = null;
  const C = D.mid.map(m => { if (prev && prev !== m.st) y += inner * 3.4; prev = m.st; const h = Math.max(2, m.v * k), o = { y, h, r: m }; y += h + inner; return o; }), off = (H - y + inner) / 2; C.forEach(o => o.y += off);
  const S = byS.map(([s, v]) => { const mine = C.filter(c => c.r.st === s), a = mine[0].y, b = mine.at(-1).y + mine.at(-1).h, h = v * k; return { y: (a + b) / 2 - h / 2, h, r: [s, v] }; });
  const rib = (x0, y0, x1, y1, h) => { const c = (x0 + x1) / 2; return `M${x0} ${y0}C${c} ${y0} ${c} ${y1} ${x1} ${y1}L${x1} ${y1 + h}C${c} ${y1 + h} ${c} ${y0 + h} ${x0} ${y0 + h}Z`; };
  const gO = {}, cI = {}, sI = {}, R = [];
  for (const c of C) for (const g of G) {
    const v = D.links[g.r[0] + '|' + c.r.id]; if (!v) continue; const h = v * k;
    const y0 = g.y + (gO[g.r[0]] = gO[g.r[0]] || 0), y1 = c.y + (cI[c.r.id] = cI[c.r.id] || 0); gO[g.r[0]] += h; cI[c.r.id] += h;
    R.push({ x0: x[0] + nw, y0, x1: x[1], y1, h, v, st: c.r.st, g: g.r[0], c: c.r.id });
  }
  for (const c of C) { const s = S.find(q => q.r[0] === c.r.st); const y1 = s.y + (sI[c.r.st] = sI[c.r.st] || 0); sI[c.r.st] += c.h; R.push({ x0: x[1] + nw, y0: c.y, x1: x[2], y1, h: c.h, v: c.r.v, st: c.r.st, c: c.r.id, last: 1 }); }
  const T = (v, t) => esc(`<b>${t}</b>${cr(v)}, ${pct(v / D.total)} of the total`);
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="Input spend by sector, commodity and whether a hedge works">
    <g>${R.map(r => `<path class="rb" data-g="${esc(r.g || '')}" data-c="${r.c}" data-s="${r.st}" d="${rib(r.x0, r.y0, r.x1, r.y1, r.h)}" fill="var(--${r.st})" opacity="${r.last ? .34 : .2}"/>`).join('')}</g>
    ${G.map(g => `<g class="nd" data-g="${esc(g.r[0])}" data-tip="${T(g.r[1], g.r[0])}"><rect x="${x[0]}" y="${g.y}" width="${nw}" height="${g.h}" fill="var(--ink)"/><rect x="0" y="${g.y - 6}" width="${x[0]}" height="${Math.max(20, g.h + 12)}" fill="transparent"/><text x="${x[0] - 9}" y="${g.y + g.h / 2 + 4}" text-anchor="end">${esc(g.r[0])}</text></g>`).join('')}
    ${C.map(c => `<g class="nd" data-c="${c.r.id}" data-tip="${esc(`<b>${c.r.n}</b>${cr(c.r.v)}. ${STATUS[c.r.st].t}${M.hedge[c.r.list[0]].name && c.r.list.length === 1 ? ': ' + M.hedge[c.r.list[0]].name : ''}${c.r.list.length > 1 ? '. ' + c.r.list.slice(0, 6).map(nm).join(', ') : ''}`)}"><rect x="${x[1]}" y="${c.y}" width="${nw}" height="${c.h}" fill="var(--${c.r.st})"/><rect x="${x[1]}" y="${c.y - 3}" width="150" height="${Math.max(16, c.h + 6)}" fill="transparent"/><text x="${x[1] + nw + 7}" y="${c.y + c.h / 2 + 4}" style="paint-order:stroke;stroke:var(--panel);stroke-width:4px;stroke-linejoin:round">${esc(c.r.n)}</text></g>`).join('')}
    ${S.map(s => `<g class="nd" data-s="${s.r[0]}" data-tip="${esc(`<b>${STATUS[s.r[0]].t}</b>${STATUS[s.r[0]].d}`)}"><rect x="${x[2]}" y="${s.y}" width="${nw}" height="${s.h}" fill="var(--${s.r[0]})"/><rect x="${x[2]}" y="${s.y - 14}" width="208" height="${s.h + 28}" fill="transparent"/><text class="st" x="${x[2] + nw + 10}" y="${s.y + s.h / 2 - 1}">${STATUS[s.r[0]].t}</text><text class="v" x="${x[2] + nw + 10}" y="${s.y + s.h / 2 + 17}">₹${Math.round(s.r[1] / D.total * 100)} of every ₹100</text></g>`).join('')}
  </svg><canvas></canvas>`;
  // Isolate whatever is under the pointer.
  let pick = null; const svg = $('svg', el);
  const match = r => !pick || (pick.g ? r.g === pick.g || (r.last && D.links[pick.g + '|' + r.c]) : pick.c ? r.c === pick.c : r.st === pick.s);
  const paint = () => $$('.rb', el).forEach((p, i) => p.classList.toggle('dim', !match(R[i])));
  svg.addEventListener('pointerover', e => { const n = e.target.closest('.nd'); pick = n ? { g: n.dataset.g, c: n.dataset.c, s: n.dataset.s } : null; paint(); });
  svg.addEventListener('pointerleave', () => { pick = null; paint(); });
  svg.addEventListener('click', e => { const c = e.target.closest('.nd')?.dataset.c; if (c && !c.startsWith('other')) location.hash = '#/market/' + c; });
  // Money moving along the ribbons. Spend with no hedge drops out at the end.
  if (still) return;
  const cv = $('canvas', el), dpr = Math.min(2, devicePixelRatio || 1), cx = cv.getContext('2d'); cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
  const col = {}; ORDER.forEach(s => col[s] = css('--' + s)); const legs = R.filter(r => !r.last), out = {}; R.filter(r => r.last).forEach(r => out[r.c] = r); const tot = sum(legs, r => r.h);
  const mk = p => { let u = Math.random() * tot, i = 0; while (i < legs.length - 1 && (u -= legs[i].h) > 0) i++; const r = legs[i], o = out[r.c], a = Math.random(); return Object.assign(p, { r, o, a, b: (r.y1 + r.h * a - o.y0) / o.h, t: 0, sp: .0026 + Math.random() * .0016, j: Math.random() * 6 }); };
  const P = Array.from({ length: Math.round(clamp(W / 3.4, 160, 380)) }, () => { const p = mk({}); p.t = Math.random() * 2; return p; });
  const ease = s => s * s * (3 - 2 * s); let on = true, vis = true;
  const io = 'IntersectionObserver' in window ? new IntersectionObserver(a => { vis = a[0].isIntersecting; }) : null; io && io.observe(el);
  const f = () => {
    if (!on) return; requestAnimationFrame(f); if (!vis || document.hidden) return;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, W, H);
    for (const p of P) {
      p.t += p.sp; const lost = p.r.st === 'none' || p.r.st === 'barely'; if (p.t >= 2) { mk(p); continue; }
      const two = p.t >= 1, q = two ? p.o : p.r, s = two ? p.t - 1 : p.t, a = two ? p.b : p.a; if (!match(p.r) && !(pick && pick.g && p.r.g === pick.g)) continue;
      const X = q.x0 + (q.x1 - q.x0) * s, fall = lost && two && s > .45 ? Math.pow((s - .45) / .55, 2) : 0;
      const Y = q.y0 + (q.y1 - q.y0) * ease(s) + q.h * clamp(a, .02, .98) + fall * (26 + p.j * 7);
      cx.globalAlpha = (1 - fall) * .95; cx.fillStyle = col[p.r.st]; cx.beginPath(); cx.arc(X, Y, 1.9, 0, 6.3); cx.fill();
    }
    cx.globalAlpha = 1;
  };
  requestAnimationFrame(f); flowStop = () => { on = false; io && io.disconnect(); flowStop = null; };
}
function splitBars(all) {      // phone version of the same picture
  const D = flowData(all);
  return ORDER.map(s => { const v = sum(D.mid.filter(m => m.st === s), m => m.v); return v ? `<div><div style="display:flex;justify-content:space-between;gap:10px"><b>${STATUS[s].t}</b><span class="num">₹${Math.round(v / D.total * 100)} of ₹100</span></div><div style="height:12px;border-radius:2px;margin:5px 0;background:var(--${s});width:${v / D.total * 100}%"></div><p class="note">${D.mid.filter(m => m.st === s).slice(0, 4).map(m => m.n === 'Others' ? 'others' : m.n).join(', ')}</p></div>` : ''; }).join('');
}

function sparkline(c, W = 260, H = 66) {
  const s = rebase(indiaSeries(c) || worldRupee(c)).filter(p => p && p.t >= FY0), lo = Math.min(...s.map(p => p.v), 92), hi = Math.max(...s.map(p => p.v), 108), a = s[0].t, b = s.at(-1).t;
  const x = t => (t - a) / (b - a) * (W - 10) + 3, y = v => 5 + (hi - v) / (hi - lo) * (H - 10), e = s.at(-1), col = e.v >= 100 ? 'var(--up)' : 'var(--down)';
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" aria-hidden="true"><line x1="0" x2="${W}" y1="${y(100)}" y2="${y(100)}" stroke="var(--line2)" stroke-dasharray="2 4"/><path d="${path(s.map(p => [x(p.t), y(p.v)]))}" fill="none" stroke="${col}" stroke-width="2.2" stroke-linejoin="round"/><circle cx="${x(e.t)}" cy="${y(e.v)}" r="4" fill="${col}"/></svg>`;
}

function viewOverview(root) {
  const S = M.companies.filter(c => c.year && bears(c)), bill = sum(S, c => c.bill_now), priced = sum(S, c => sum(c.inputs, i => i.priced ? i.spend : 0));
  const D = flowData(false), share = s => Math.round(sum(D.mid.filter(m => m.st === s), m => m.v) / D.total * 100);
  const eff = {}; S.forEach(c => c.inputs.forEach(i => { if (i.priced) eff[i.c] = (eff[i.c] || 0) + i.spend * M.markets[i.c].vs_fy; }));
  const moved = Object.entries(eff).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 8);
  const today = new Date().toISOString().slice(0, 10), ev = M.calendar.filter(e => e.date >= today);
  root.innerHTML = `<div class="view">
    <section class="lede"><h1>Indian companies are paying <span class="${bill > 0 ? 'up' : 'down'}">${cr(Math.abs(bill)).replace(/cr$/, 'crore')}</span> ${bill > 0 ? 'more' : 'less'} than last year for the same inputs</h1>
      <p>That is ${pct(Math.abs(bill) / priced)} on top of the ${M.fy} bill for ${S.length} companies whose margins take the hit, at last year's volumes and today's Indian prices. Only ₹${share('works')} of every ₹100 they spend has a hedge that has worked.</p></section>
    <section class="block"><header><div><h2>Where the money goes, and whether it can be hedged</h2><p>Each input is matched to its best futures contract, then judged on how much of the variance in Indian prices that contract removed in years the test had not seen.</p></div>${seg('uni', [['b', `${M.companies.filter(c => c.spend && bears(c)).length} that carry the cost`], ['a', 'All 75']], 'b', 'Which companies')}</header>
      <div class="panel"><div class="flow" id="flow"></div><div class="split" id="split"></div></div></section>
    <section class="block"><header><div><h2>Who is hit hardest</h2><p id="rankwhy"></p></div><div class="bar">${seg('when', [['now', 'Since last year'], ['bad', 'In a bad year']], 'now', 'Period')}${seg('unit', [['cr', '₹ crore'], ['eb', '% of EBITDA']], 'cr', 'Unit')}</div></header><div class="panel"><div id="rank"></div></div></section>
    <section class="block"><header><div><h2>What is driving it</h2><p>Price paid in India since April 2025. The dotted line is the ${M.fy} average.</p></div></header>
      <div class="multi">${moved.map(([c, v]) => `<a href="#/market/${c}"><span class="hd"><span>${nm(c)}</span><span class="${v > 0 ? 'up' : 'down'}">${pct(M.markets[c].vs_fy, 1)}</span></span>${sparkline(c)}<span class="sub">${v > 0 ? 'Adds' : 'Saves'} ${cr(Math.abs(v))} a year</span></a>`).join('')}</div></section>
    ${ev.length ? `<section class="block"><header><div><h2>Dates that change a cost or a hedge</h2><p>Each one looked up on ${day(M.corrections._meta.checked)}.</p></div></header><div class="dates">${ev.slice(0, 5).map(e => { const n = Math.ceil((Date.parse(e.date) - Date.now()) / 864e5); return `<article class="${n < 31 ? 'soon' : ''}"><time datetime="${e.date}">${day(e.date)} <span class="mute">${n <= 0 ? 'today' : n === 1 ? 'tomorrow' : n + ' days'}</span></time><b>${e.title}</b><span class="d">${e.why}. <a href="${e.src}" target="_blank" rel="noopener">Source</a></span></article>`; }).join('')}</div></section>` : ''}
  </div>`;
  const flow = $('#flow', root), split = $('#split', root), wide = () => innerWidth > 860;
  const draw = all => { split.innerHTML = splitBars(all); if (wide()) drawFlow(flow, all); };
  draw(false); onSeg(root, 'uni', v => draw(v === 'a'));
  let when = 'now', unit = 'cr'; const upd = ranking($('#rank', root));
  const go = () => {
    const v = c => (when === 'now' ? c.bill_now : c.year.p95) / (unit === 'eb' ? c.ebitda : 1), L = S.filter(c => unit === 'cr' || !c.eb_flag).sort((a, b) => v(b) - v(a)).slice(0, 12);
    $('#rankwhy', root).textContent = when === 'now' ? `${M.fy} volumes at today's Indian prices, before any hedge or price rise the company has made.` : `Extra cost over the next 12 months on top of today's prices, before any hedge. In testing, costs ended above it about 1 time in ${oneIn()}.`;
    upd(L.map(c => ({ id: c.id, name: c.name, href: '#/company/' + c.id, v: v(c), tip: `<b>${esc(c.name)}</b>${when === 'now' ? cr(c.bill_now, 1) + ' against last year' : cr(c.year.p95, 1) + ' in a bad year'}<br>${pct(v(c) * (unit === 'eb' ? 1 : 1 / c.ebitda))} of EBITDA<br>Mostly ${lower(nm([...c.inputs].filter(i => i.priced).sort((a, b) => Math.abs(b.spend * M.markets[b.c].vs_fy) - Math.abs(a.spend * M.markets[a.c].vs_fy))[0].c))}` })), x => unit === 'eb' ? pct(x) : cr(x));
  };
  go(); onSeg(root, 'when', v => { when = v; go(); }); onSeg(root, 'unit', v => { unit = v; go(); });
  return () => { flowStop && flowStop(); };
}
