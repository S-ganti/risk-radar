// ------------------------------------------------------------------ markets --
const buyers = c => M.companies.map(o => ({ o, x: (o.inputs || []).find(i => i.c === c) })).filter(b => b.x).sort((a, b) => b.x.spend - a.x.spend);
const FAM = [['Metals and minerals', ['base', 'precious']], ['Oil and products', ['oil']], ['Gas, coal and power', ['gas']], ['Chemicals and plastics', ['petchem', 'fert']], ['Food and farm', ['ag']], ['Battery and specialist', ['critical']], ['Freight', ['freight']]];
// Squarified treemap: fills a rectangle with boxes whose areas follow the values.
function squarify(items, x, y, w, h) {
  const out = [], L = items.filter(i => i.v > 0).sort((a, b) => b.v - a.v), k = w * h / sum(L, i => i.v); let row = [], i = 0;
  const worst = (r, side) => { const s = sum(r, q => q.v * k), mx = r[0].v * k, mn = r.at(-1).v * k; return Math.max(side * side * mx / (s * s), s * s / (side * side * mn)); };
  while (i < L.length) {
    const side = Math.min(w, h); if (!row.length || worst([...row, L[i]], side) <= worst(row, side)) { row.push(L[i++]); if (i < L.length) continue; }
    const s = sum(row, q => q.v * k) / side; let o = 0;
    for (const q of row) { const t = q.v * k / s; out.push(w >= h ? { ...q, x, y: y + o, w: s, h: t } : { ...q, x: x + o, y, w: t, h: s }); o += t; }
    if (w >= h) { x += s; w -= s; } else { y += s; h -= s; } row = [];
  }
  return out;
}
// Lines a name needs at this size and width, or 0 if one of its words is too wide.
const pen = document.createElement('canvas').getContext('2d');
function wrap(t, px, w) { pen.font = `650 ${px}px "Mona Sans"`; const W = x => pen.measureText(x).width + 1; let n = 1, l = ''; for (const x of t.split(' ')) { if (W(x) > w) return 0; const j = l ? l + ' ' + x : x; if (W(j) > w) { n++; l = x; } else l = j; } return n; }
function viewMarkets(root) {
  const used = new Set(M.companies.flatMap(c => (c.inputs || []).map(i => i.c))), ids = Object.keys(M.sheet).filter(c => used.has(c)), tally = L => { const o = {}; L.forEach(c => (c.inputs || []).forEach(i => o[i.c] = (o[i.c] || 0) + i.spend)); return o; };
  const every = tally(M.companies), carry = tally(M.companies.filter(c => c.spend && bears(c))), small = innerWidth < 860; let size = small ? 'same' : 'carry', color = 'hedge';
  root.innerHTML = `<div class="view"><section class="block"><header><div><h1>How well ${ids.length} inputs can be hedged</h1><p id="say"></p></div></header>
    <div class="bar">${seg('size', [['carry', 'Exposed spend'], ['all', 'All spend'], ['same', 'Same size']], size, 'Size of each box')}${seg('col', [['hedge', 'Hedge'], ['price', 'Price change']], color, 'Colour of each box')}</div>
    <div class="map" id="map"></div><div id="ky"></div></section></div>`;
  const map = $('#map', root), W = map.clientWidth, nodes = {}, heads = {};
  const go = () => {
    const spend = size === 'all' ? every : carry, pos = {}, head = {}; let H;
    if (size === 'same') {
      const cw = small ? 104 : 138, cols = Math.max(2, Math.floor((W + 4) / (cw + 4))), w = (W - 4 * (cols - 1)) / cols, h = 74; let y = 0;
      for (const [t, f] of FAM) { const L = ids.filter(c => f.includes(M.sheet[c].fam)).sort((a, b) => every[b] - every[a]); if (!L.length) continue; head[t] = [0, y]; y += 28; L.forEach((c, i) => pos[c] = [i % cols * (w + 4), y + Math.floor(i / cols) * (h + 4), w, h]); y += Math.ceil(L.length / cols) * (h + 4) + 18; }
      H = y - 18;
    } else {
      H = small ? 900 : 640; const fam = FAM.map(([t, f]) => ({ t, L: ids.filter(c => f.includes(M.sheet[c].fam) && spend[c]).map(c => ({ c, v: spend[c] })) })).map(q => ({ ...q, v: sum(q.L, x => x.v) })).filter(q => q.v), floor = sum(fam, q => q.v) * .004;
      for (const q of squarify(fam, 0, 0, W + 6, H + 6)) { const bar = q.h > 60 ? 24 : 0; if (bar && q.w > 90) head[q.t] = [q.x, q.y, q.w - 12]; for (const r of squarify(q.L.map(x => ({ ...x, v: Math.max(x.v, floor * .3) })), q.x, q.y + bar, q.w - 6, q.h - bar - 6)) pos[r.c] = [r.x, r.y, Math.max(1, r.w - 2), Math.max(1, r.h - 2)]; }
    }
    map.style.height = H + 'px';
    for (const [t] of FAM) { let n = heads[t]; if (!n) { n = heads[t] = document.createElement('h3'); n.textContent = t; map.appendChild(n); } const p = head[t]; n.style.opacity = p ? 1 : 0; if (p) { n.style.transform = `translate(${p[0]}px,${p[1]}px)`; n.style.maxWidth = p[2] ? p[2] + 'px' : ''; } }
    for (const c of ids) {
      const k = M.markets[c], v = k && k.kind ? k.vs_fy : null, h = M.hedge[c]; let n = nodes[c];
      if (!n) { n = nodes[c] = document.createElement('a'); n.href = '#/market/' + c; n.innerHTML = `<b>${esc(nm(c))}</b><span>${v == null ? 'no free price' : pct(v, 1)}</span>`; n.dataset.tip = `<b>${nm(c)}</b>${cr(every[c])} a year across ${plural(buyers(c).length, 'company')}<br>${STATUS[h.status].t}${h.name ? ': ' + h.name : ''}${h.how === 'measured' ? ', ' + pct(h.oos) + ' of the variance removed' : ''}`; map.appendChild(n); }
      const p = pos[c]; const fit = p && [[13.8, 20], [11.5, 12]].map(([px, pad]) => { const l = wrap(nm(c), px, p[2] - pad); return !l || l * px * 1.18 + pad > p[3] ? '' : (px < 13 ? 'snug ' : 'full ') + (l * px * 1.18 + pad + px * 1.4 > p[3] || v == null && p[2] < 90 ? 'one' : ''); }).find(Boolean);
      n.className = `cellm ${color === 'hedge' ? 's-' + h.status : 'px'} ${fit || 'tiny'}`; n.style.setProperty('--mix', v == null ? '0%' : clamp(Math.abs(v) * 85, 6, 62) + '%'); n.style.setProperty('--dir', v == null ? 'var(--line2)' : v > 0 ? 'var(--up)' : 'var(--down)');
      n.style.opacity = p ? 1 : 0; n.style.visibility = p ? '' : 'hidden'; if (p) { n.style.transform = `translate(${p[0]}px,${p[1]}px)`; n.style.width = p[2] + 'px'; n.style.height = p[3] + 'px'; }
    }
    $('#say', root).textContent = size === 'same' ? `Every input the 75 companies buy, by family.` : size === 'all' ? 'Box size is what all 75 companies spend in a year. Refiners buying crude oil dominate.' : 'Box size is yearly spend by the companies whose margins take the hit.';
    $('#ky', root).innerHTML = color === 'hedge' ? keyHTML() : `<div class="key"><span><i class="sw" style="--c:var(--up)"></i>Dearer than the ${M.fy} average</span><span><i class="sw" style="--c:var(--down)"></i>Cheaper</span><span><i class="sw" style="--c:var(--line2)"></i>No free price</span><span>Stronger colour, larger move. Prices paid in India, or the world price in rupees where India publishes none.</span></div>`;
  };
  go(); onSeg(root, 'size', v => { size = v; go(); }); onSeg(root, 'col', v => { color = v; go(); });
}
let SHEET = null;
const sheetFull = () => SHEET || (SHEET = fetch('./data/commodities.json').then(r => r.json()).then(j => Object.fromEntries(Object.values(j.commodities).map(x => [x.id, x]))).catch(() => ({})));

const priced = () => inputChoices().filter(o => M.markets[o[0]] && M.markets[o[0]].kind);
const paidSeries = c => indiaSeries(c) || worldRupee(c);
function priceChart(el, c, { y = '5', vs = '', h = 400 } = {}) {
  const k = M.markets[c], from = +y ? Date.now() - y * 365.25 * 864e5 : 0, short = v => num(v, v < 10 ? 1 : 0);
  if (vs && M.markets[vs] && M.markets[vs].kind) return lineChart(el, { series: [{ pts: rebase(paidSeries(vs)).filter(Boolean), color: 'var(--barely)', width: 2, name: nm(vs) }, { pts: rebase(paidSeries(c)).filter(Boolean), color: 'var(--works)', width: 2.6, name: nm(c) }], from, fmt: short, h });
  const ind = k.kind === 'india' ? indiaSeries(c) : null, wld = k.world && k.world.grade !== 'C' ? worldRupee(c) : null, S = [];
  if (ind && wld) S.push({ pts: rebase(wld).filter(Boolean), color: 'var(--ink3)', width: 1.4, name: 'World price' });
  S.push({ pts: (ind ? rebase(ind) : wld).filter(Boolean), color: 'var(--works)', width: 2.6, name: ind ? 'India paid' : 'Price' }); if (S.length > 1) S.reverse();
  lineChart(el, { series: S, fan: k.fan, from, fmt: short, h });
}

function viewMarket(root, c) {
  const k = M.markets[c], s = M.sheet[c]; if (!s && !k) { root.innerHTML = '<p class="loading">No input with that name. <a href="#/markets">See them all</a>.</p>'; return; }
  const h = M.hedge[c] || { status: 'none' }, B = buyers(c), ind = k && k.kind === 'india' ? indiaSeries(c) : null, wld = k && k.world && k.world.grade !== 'C' ? worldRupee(c) : null, w = k && k.world;
  const say = !k || !k.kind ? `There is no free, usable price for ${lower(nm(c))}. That is a gap we show rather than fill.` :
    `${k.kind === 'india' ? 'Indian buyers pay' : 'In rupees it costs'} ${pct(Math.abs(k.vs_fy))} ${k.vs_fy >= 0 ? 'more' : 'less'} than the ${M.fy} average${ind && wld ? `, while the world price in rupees is ${pct(Math.abs(w.vs_fy))} ${w.vs_fy >= 0 ? 'higher' : 'lower'}` : ''}. The next 12 months could average anywhere from ${pct(k.year.p5, 1)} to ${pct(k.year.p95, 1)} against today.`;
  root.innerHTML = `<div class="view"><section class="block"><header><div><p><a href="#/markets">All inputs</a></p><h1>${esc(nm(c))}</h1><p class="lead">${say}</p></div></header>${k && k.kind ? `<div class="bar">${seg('rng', [['2', '2 years'], ['5', '5 years'], ['0', 'All']], '5', 'Time range')}<label class="pick">Compare with <select id="vs"><option value="">nothing</option>${priced().filter(o => o[0] !== c).map(o => `<option value="${o[0]}">${esc(o[1])}</option>`).join('')}</select></label>${icoBtn('pinp', 'push-pin', 'Pin to my board')}</div>` : ''}
      ${k && k.kind ? `<div><div class="key" id="chk" style="margin-bottom:10px">${ind ? `<span><i class="sw" style="--c:var(--works)"></i>What India paid (official index)</span>${wld ? '<span><i class="sw" style="--c:var(--ink3)"></i>World price in rupees</span>' : ''}` : `<span><i class="sw" style="--c:var(--works)"></i>${esc(k.src)}, in rupees</span>`}<span><i class="sw" style="--c:var(--band)"></i>Range for the next year</span><span>${ind ? `${M.fy} average = 100` : k.world.unit}</span></div><div id="ch"></div></div>` : ''}</section>
    <section class="two"><div class="block"><h2>Who buys it</h2>${B.length ? '<div id="buy"></div>' : '<p class="note">None of the 75 companies buys enough to matter.</p>'}</div>
      <div class="block"><h2>Can it be hedged?</h2><div class="panel block"><span class="pill"><i class="sw s-${h.status}"></i><b>${STATUS[h.status].t}</b></span>
        ${h.name ? `<dl class="dl"><dt>Best contract</dt><dd>${h.name}</dd>${h.how === 'measured' ? `<dt>Variance removed, 6-month moves</dt><dd class="num">${pct(h.oos)}</dd><dt>Variance removed, 3-month moves</dt><dd class="num">${pct(h.oos3)}</dd><dt>Best ratio</dt><dd class="num">${num(h.ratio, 2)} of value${h.lag ? ', Indian price follows a month later' : ''}</dd>` : h.how === 'index' ? '<dt>Fit</dt><dd>Contracts are usually priced off this benchmark, so the hedge tracks by design</dd>' : '<dt>Fit</dt><dd>Cannot be tested without a paid price history</dd>'}${h.link ? `<dt>Why it should track</dt><dd>${h.link}</dd>` : ''}<dt>Where</dt><dd>${h.place === 'onshore' ? 'India, in rupees' : h.place ? 'Overseas, through an authorised bank' : 'See contract'}</dd>${M.contracts.onshore[h.i] ? `<dt>Lot</dt><dd>${num(M.contracts.onshore[h.i].lot)} ${M.contracts.onshore[h.i].lot_unit}${M.markets[h.i].world ? ', about ' + cr(M.contracts.onshore[h.i].per_price_unit * M.markets[h.i].world.inr / 1e7).replace('₹0 cr', '₹' + num(M.contracts.onshore[h.i].per_price_unit * M.markets[h.i].world.inr / 1e5, 1) + ' lakh') : ''}</dd>` : ''}</dl>${h.how === 'measured' ? `<p class="note">Measured against the average price Indian buyers reported. If your supplier invoices off the benchmark itself, your own fit will be closer.</p><a href="#/hedge/${c}">Open in the hedge desk</a>` : ''}` : '<p>Nothing listed anywhere covers this. What works instead: price clauses, longer agreements, a second source, or stock.</p>'}</div></div></section>
    <section class="half" id="facts"></section></div>`;
  if (k && k.kind) {
    let y = '5', vs = ''; const key = $('#chk', root).innerHTML;
    const draw = () => { $('#chk', root).innerHTML = vs ? `<span><i class="sw" style="--c:var(--works)"></i>${esc(nm(c))}</span><span><i class="sw" style="--c:var(--barely)"></i>${esc(nm(vs))}</span><span>${M.fy} average = 100</span>` : key; priceChart($('#ch', root), c, { y, vs, h: innerWidth < 860 ? 280 : 420 }); };
    draw(); onSeg(root, 'rng', v => { y = v; draw(); }); $('#vs', root).onchange = e => { vs = e.target.value; draw(); };
    $('#pinp', root).onclick = () => pin('price', { c, y, vs });
  }
  if (B.length) ranking($('#buy', root))(B.slice(0, 10).map(b => ({ id: b.o.id, name: b.o.name, href: '#/company/' + b.o.id, v: b.x.spend, tip: `<b>${esc(b.o.name)}</b>${pct(b.x.share)} of operating cost<br>${REACH[b.o.reach]}` })), v => cr(v));
  sheetFull().then(all => {
    const f = all[c], el = $('#facts', root); if (!f || !el) return; const bars = L => { const m = Math.max(...L.map(x => x[1])); return `<div style="display:grid;gap:7px">${L.map(([n, v]) => `<div style="display:grid;grid-template-columns:150px 1fr 42px;gap:10px;align-items:center;font-size:.92rem"><span>${esc(n)}</span><span style="height:9px;border-radius:1px;background:var(--ink);opacity:${/rest|other/i.test(n) ? .25 : .75};width:${v / m * 100}%"></span><span class="num r">${v}%</span></div>`).join('')}</div>`; };
    el.innerHTML = `${f.prod && f.prod.length ? `<div class="panel block"><h3>Who produces it</h3>${bars(f.prod.slice(0, 7))}</div>` : ''}${f.drv && f.drv.length ? `<div class="panel block"><h3>What moves the price</h3><ul class="plain">${f.drv.slice(0, 6).map(d => `<li>${esc(d)}</li>`).join('')}</ul></div>` : ''}${f.src ? `<p class="note">Reference facts: ${esc(f.src)}. Compiled July 2026.</p>` : ''}`;
  });
}
