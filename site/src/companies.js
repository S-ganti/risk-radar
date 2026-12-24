// ---------------------------------------------------------------- companies --
const canHedge = c => (c.by_hedge.works + c.by_hedge.partly) / c.spend;

function scatter(el, list) {
  const W = el.clientWidth, H = innerWidth < 860 ? 400 : 500, m = { l: 50, r: 22, t: 16, b: 44 };
  const pts = list.filter(c => c.year && c.year.p95 > 0 && !c.eb_flag).map(c => ({ c, x: canHedge(c), y: c.year.p95 / c.ebitda, r: clamp(Math.sqrt(c.spend) / 26, 4, 30) })).sort((a, b) => b.r - a.r);
  const lo = Math.log10(.008), hi = Math.log10(Math.max(6, ...pts.map(p => p.y * 1.25)));
  const X = v => m.l + 10 + v * (W - m.l - m.r - 20), Y = v => m.t + (hi - Math.log10(Math.max(.009, v))) / (hi - lo) * (H - m.t - m.b);
  const boxes = pts.map(p => [X(p.x) - p.r, Y(p.y) - p.r, X(p.x) + p.r, Y(p.y) + p.r, p.c.id]), lab = [];
  for (const p of [...pts].sort((a, b) => b.y * Math.sqrt(b.r) - a.y * Math.sqrt(a.r))) {
    const w = p.c.name.length * 6.6, x = X(p.x), y = Y(p.y), right = x + p.r + 5 + w < W - 4, bx = right ? x + p.r + 5 : x - p.r - 5 - w, b = [bx, y - 9, bx + w, y + 7];
    if (bx < m.l || boxes.some(o => o[4] !== p.c.id && b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) continue;
    boxes.push(b); lab.push(`<text x="${right ? x + p.r + 5 : x - p.r - 5}" y="${y + 4}" text-anchor="${right ? 'start' : 'end'}" font-size="12.5" font-weight="560" style="pointer-events:none;paint-order:stroke;stroke:var(--panel);stroke-width:3px">${esc(p.c.name)}</text>`);
    if (lab.length > (W < 700 ? 9 : 24)) break;
  }
  const fill = { absorbs: 'var(--none)', late: 'var(--barely)', sells: 'var(--works)', through: 'transparent' };
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="Companies by how much of their spend can be hedged and how large a bad year is">
    ${[.01, .03, .1, .3, 1, 3].filter(v => Math.log10(v) < hi).map(v => `<line class="grid" x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}"/><text class="ax" x="${m.l - 8}" y="${Y(v) + 4}" text-anchor="end">${pct(v, 0, 0)}</text>`).join('')}
    ${[0, .25, .5, .75, 1].map(v => `<text class="ax" x="${X(v)}" y="${H - 24}" text-anchor="middle">${pct(v, 0, 0)}</text>`).join('')}
    <text class="ax" x="${X(.5)}" y="${H - 5}" text-anchor="middle">Share of input spend with a full or partial hedge</text>
    ${pts.map(p => `<a href="#/company/${p.c.id}" data-tip="${esc(`<b>${p.c.name}</b>${REACH[p.c.reach]}. Bad year: ${cr(p.c.year.p95, 1)}, ${pct(p.y)} of EBITDA. ${pct(p.x)} of ${cr(p.c.spend)} can be hedged.`)}"><circle cx="${X(p.x)}" cy="${Y(p.y)}" r="${p.r}" fill="${fill[p.c.reach]}" fill-opacity=".78" stroke="${p.c.reach === 'through' ? 'var(--ink3)' : 'var(--panel)'}" stroke-width="1.5"/></a>`).join('')}${lab.join('')}</svg>`;
}
function testWord(c) {
  const t = c.test; if (t.skip) return 'Not tested';
  if (t.verdict === 'none') return 'No clear effect';
  return t.verdict === 'hurts' ? (c.reach === 'sells' ? 'Moves with its output price' : 'Falls when inputs rise') : 'Rises when inputs rise';
}
function viewCompanies(root) {
  let reach = 'carry', key = 'bill', dir = -1, q = '';
  const V = { name: c => c.name, spend: c => c.spend || 0, bill: c => c.year ? c.bill_now - (c.sales_now || 0) : -1e12, bad: c => c.year ? c.year.p95 : -1e12, eb: c => c.year && !c.eb_flag ? c.year.p95 / c.ebitda : -1e12, hedge: c => c.spend ? canHedge(c) : 0 };
  root.innerHTML = `<div class="view"><section class="block"><header><div><h1>A bad year, company by company</h1><p>High and left is the uncomfortable corner: a large hit, and little that can be done about it on an exchange.</p></div>${seg('reach', [['carry', 'Carry the cost'], ['sells', 'Sell it'], ['through', 'Pass it on'], ['all', 'All']], reach, 'Which companies')}</header>
    <div class="panel"><div id="sc"></div><div class="key" style="margin-top:12px"><span><i class="sw" style="--c:var(--none);border-radius:50%"></i>Absorbs price rises</span><span><i class="sw" style="--c:var(--barely);border-radius:50%"></i>Passes them on late</span><span><i class="sw" style="--c:var(--works);border-radius:50%"></i>Sells the commodity</span><span><i class="sw" style="--c:transparent;border:1.5px solid var(--ink3);border-radius:50%"></i>Passes them through</span><span>Circle size: yearly input spend. Vertical scale is logarithmic.</span></div></div></section>
    <section class="block"><header><div><h2>The full list</h2></div><div class="bar"><input type="search" id="q" placeholder="Filter by name or sector" aria-label="Filter companies"><button class="btn quiet" id="dl">Download CSV</button></div></header><div class="panel scroll" style="padding:4px 10px"><table id="tb"></table></div></section></div>`;
  const pickR = c => reach === 'all' || (reach === 'carry' ? bears(c) : c.reach === reach), list = () => M.companies.filter(c => pickR(c) && (!q || (c.name + c.sector + c.group).toLowerCase().includes(q))).sort((a, b) => { const x = V[key](a), y = V[key](b); return (x > y ? 1 : x < y ? -1 : 0) * dir; });
  const heads = [['name', 'Company'], ['spend', 'Input spend, ' + M.fy, 1], ['bill', 'Change since last year', 1], ['bad', 'Bad year', 1], ['eb', 'of EBITDA', 1], ['hedge', 'Can be hedged', 1]];
  const table = () => { $('#tb', root).innerHTML = `<thead><tr>${heads.map(([k, t, r]) => `<th class="${r ? 'r' : ''}" ${k === key ? `aria-sort="${dir < 0 ? 'descending' : 'ascending'}"` : ''}><button data-k="${k}">${t}${k === key ? (dir < 0 ? ' ↓' : ' ↑') : ''}</button></th>`).join('')}<th>Share price test</th></tr></thead><tbody>${list().map(c => `<tr data-go="#/company/${c.id}"><td><a href="#/company/${c.id}" style="color:inherit;font-weight:600;text-decoration:none">${esc(c.name)}</a><br><span class="mute" style="font-size:.86rem">${esc(c.sector)}</span></td><td class="r">${c.spend ? cr(c.spend) : ''}</td>${c.year ? `<td class="r ${V.bill(c) > 0 ? 'up' : 'down'}">${cr(V.bill(c), 1)}</td><td class="r">${cr(c.year.p95)}</td><td class="r">${c.eb_flag ? 'check' : pct(c.year.p95 / c.ebitda)}</td>` : `<td class="r mute" colspan="3">${c.no_rupee.startsWith('Only') ? 'Too few prices' : 'Held out'}</td>`}<td class="r">${c.spend ? pct(canHedge(c)) : ''}</td><td>${testWord(c)}</td></tr>`).join('')}</tbody>`; };
  const all = () => { scatter($('#sc', root), M.companies.filter(pickR)); table(); };
  all(); onSeg(root, 'reach', v => { reach = v; all(); });
  $('#q', root).addEventListener('input', e => { q = e.target.value.trim().toLowerCase(); table(); });
  $('#tb', root).addEventListener('click', e => { const b = e.target.closest('th button'); if (b) { if (key === b.dataset.k) dir = -dir; else { key = b.dataset.k; dir = key === 'name' ? 1 : -1; } table(); return; } const r = e.target.closest('tr[data-go]'); if (r) location.hash = r.dataset.go; });
  $('#dl', root).addEventListener('click', () => csv('risk-radar-companies.csv', ['Company', 'Sector', 'How price changes reach profit', 'Input spend FY26 (Rs cr)', 'Net change since last year (Rs cr)', 'Bad year (Rs cr)', 'EBITDA FY26 (Rs cr)', 'Share hedgeable', 'Share price test', 'Note'], list().map(c => [c.name, c.sector, REACH[c.reach], c.spend, c.year ? V.bill(c) : '', c.year ? c.year.p95 : '', c.ebitda, c.spend ? canHedge(c).toFixed(3) : '', testWord(c), c.no_rupee || c.eb_flag || ''])));
}

// Smooth outline of a set of simulated outcomes, on a fixed grid so shapes can morph.
function density(a, lo, hi, n = 90) {
  const o = new Float64Array(n), s = (hi - lo) / n; for (const v of a) { const i = Math.floor((v - lo) / s); if (i >= 0 && i < n) o[i]++; }
  let b = o; for (let k = 0; k < 3; k++) { const c = new Float64Array(n); for (let i = 0; i < n; i++) { let t = 0, w = 0; for (let j = -3; j <= 3; j++) if (b[i + j] != null) { const u = 4 - Math.abs(j); t += b[i + j] * u; w += u; } c[i] = t / w; } b = c; }
  return b;
}
function companySentence(c) {
  const top = c.inputs[0], h = M.hedge[top.c], share = top.spend / c.spend, d = c.year ? c.bill_now : 0;
  let s = `${c.name} spends about ${cr(c.spend)} a year on commodity inputs, ${share > .85 ? 'almost all of it' : pct(share) + ' of it'} on ${lower(nm(top.c))}.`;
  if (c.year) s += ` The same volumes now cost ${cr(Math.abs(d))} ${d >= 0 ? 'more' : 'less'} than in ${M.fy}${c.outputs.length && c.sales_now ? `, while what it sells earns ${cr(Math.abs(c.sales_now))} ${c.sales_now >= 0 ? 'more' : 'less'}` : ''}.`;
  if (h.how === 'measured') s += h.status === 'barely' ? ` ${h.name} is the closest contract for ${lower(nm(top.c))}, and it has barely helped.` : ` ${h.name} futures would have removed ${pct(h.oos)} of the price variance in ${lower(nm(top.c))}.`;
  else if (h.status === 'none') s += ` No futures contract covers ${lower(nm(top.c))}.`;
  return s;
}
function lotsFor(x, cov, indexed) {
  const h = M.hedge[x.c], k = h.i && M.contracts.onshore[h.i]; if (!k || !M.markets[h.i].world) return null;
  const val = k.per_price_unit * M.markets[h.i].world.inr, need = x.spend * 1e7 * (1 + (M.markets[x.c].vs_fy || 0)) * cov * (indexed ? 1 : h.ratio);
  return { lots: Math.round(need / val), name: k.name, lot: `${num(k.lot)} ${k.lot_unit}` };
}
function doNext(x) {
  const h = M.hedge[x.c], rbi = 'Needs a bank approval under RBI overseas hedging rules';
  if (h.status === 'none') return 'Fix it in the contract: price clauses, longer agreements, second source';
  if (h.status === 'untested') return `${h.name} exists. Get a paid price history before relying on it`;
  if (h.status === 'barely') return h.oos < 0 ? `Do not hedge with ${h.name}: it added risk. Use contract terms` : `${h.name} tracks it poorly. Use contract terms first`;
  const p = h.place === 'onshore' ? 'In rupees, no approval needed' : rbi;
  return h.status === 'works' ? `Hedge with ${h.name}. ${p}` : `Part hedge with ${h.name}; cover the rest in the contract. ${p}`;
}
function viewCompany(root, id) {
  const c = CO[id]; if (!c) { root.innerHTML = '<p class="loading">No company with that name. <a href="#/companies">See all 75</a>.</p>'; return; }
  const hedgeable = c.inputs.filter(x => x.priced && M.hedge[x.c].i && M.hedge[x.c].status !== 'barely').slice(0, 5), T = c.test, live = c.year;
  const cover = {}, indexed = {}; let pass = 0;
  const verdict = T.skip ? `Not run: ${T.skip}.` : T.verdict === 'none' ? `Over ${T.n} weeks, the shares show no reliable reaction to the price of its own basket. The effect may be small, passed on, or already hedged.` :
    T.verdict === 'hurts' ? (c.reach === 'through' ? `The shares fall when its basket gets dearer, even though costs are meant to pass through. Investors do not believe the pass-through is complete.` : c.reach === 'sells' ? 'The shares follow the price of what it sells, as the cost map says they should.' : 'The shares fall in weeks when its own basket gets dearer, after allowing for the market. Investors agree with the cost map.') : 'The shares rise when its basket gets dearer, the opposite of what the cost map implies. Treat the rupee figures with care.';
  root.innerHTML = `<div class="view">
    <section class="block"><header><div><p class="noprint"><a href="#/companies">All companies</a></p><h1>${esc(c.name)}</h1><p style="font-size:1.08rem">${esc(companySentence(c))}</p></div><div class="bar noprint"><button class="btn quiet" id="csv">Download CSV</button><button class="btn" id="pr">Print this page</button></div></header>
    ${live ? `<div class="facts"><div><b class="${c.bill_now >= 0 ? 'up' : 'down'}">${cr(c.bill_now, 1)}</b><span>input bill against ${M.fy}, same volumes${c.eb_flag ? '' : `. That is ${pct(Math.abs(c.bill_now / c.ebitda))} of EBITDA`}</span></div><div><b>${cr(c.year.p95)}</b><span>more again in a bad year, on top of today's prices${c.outputs.length ? ' and net of what it sells' : ''}. Costs ended above this about 1 time in ${oneIn()} in testing</span></div><div><b>${pct(canHedge(c))}</b><span>of its spend has a hedge that has worked, fully or partly</span></div></div>${c.eb_flag ? `<p class="note">${c.eb_flag}</p>` : ''}` : `<div class="stop"><h3>No rupee figure for this company</h3><p>${esc(c.no_rupee)}</p><p class="note">The spend split below still stands. We would rather leave the number out than fill the gap with a guess.</p></div>`}</section>
    <section class="block"><header><div><h2>What it buys</h2><p>Width is yearly spend. Colour is how well the best available contract has worked.</p></div>${keyHTML([...new Set(c.inputs.map(x => x.hedge))].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)))}</header>
      <div class="ingot">${c.inputs.map(x => { const w = x.spend / c.spend; return `<a class="tile s-${x.hedge}" href="#/market/${x.c}" style="flex:${x.spend} 1 0" data-tip="${esc(`<b>${nm(x.c)}</b>${cr(x.spend)}, ${pct(w)} of input spend${x.priced ? `<br>${pct(M.markets[x.c].vs_fy, 1)} against ${M.fy}` : '<br>No free price'}<br>${STATUS[x.hedge].t}${M.hedge[x.c].name ? ': ' + M.hedge[x.c].name : ''}`)}">${w > .075 || innerWidth < 860 ? `<b>${esc(nm(x.c))}</b><span class="num">${pct(w)}</span>` : ''}</a>`; }).join('')}</div></section>
    ${live && !c.outputs.length ? `<section class="block"><header><div><h2>Try a hedge</h2><p>4,000 possible years, drawn from what these prices really did together since ${day(M.sim.months[0])}. Move a slider and every year is recalculated in your browser.</p></div></header>
      <div class="two"><div class="panel stick"><div id="den"></div><div class="result" id="res" style="margin-top:14px"></div></div>
      <div class="panel sliders noprint">${hedgeable.map(x => { const h = M.hedge[x.c]; return `<div class="sl" data-c="${x.c}"><div class="hd"><span>${nm(x.c)}</span><span class="num" data-o>0%</span></div><input type="range" min="0" max="100" step="5" value="0" aria-label="Share of ${esc(nm(x.c))} hedged with ${esc(h.name)}" style="--fillc:var(--${h.status})"><span class="sub">${h.name}. <span data-l></span></span>${h.how === 'measured' ? `<label class="ck"><input type="checkbox">Our supplier invoices off this benchmark</label>` : ''}</div>`; }).join('') || '<p class="note">None of its inputs has a contract that helps, so there is nothing to slide. The levers here are contract terms.</p>'}
        <div class="sl" data-pass style="border-top:1px solid var(--line);padding-top:16px"><div class="hd"><span>Passed on to customers</span><span class="num" data-o>0%</span></div><input type="range" min="0" max="100" step="5" value="0" aria-label="Share of cost rises passed to customers" style="--fillc:var(--ink)"><span class="sub">Your judgement. We have no reliable estimate, so it starts at zero.</span></div></div></div></section>` : ''}
    <section class="block"><header><div><h2>What to do about each input</h2></div></header><div class="panel scroll" style="padding:4px 10px"><table><thead><tr><th>Input</th><th class="r">Yearly spend</th><th class="r">Price vs ${M.fy}</th><th class="r">Changes the bill by</th><th>Best contract</th><th class="r">Variance removed</th><th>Next step</th></tr></thead><tbody>${c.inputs.map(x => { const h = M.hedge[x.c], k = M.markets[x.c]; return `<tr data-go="#/market/${x.c}"><td><b>${esc(nm(x.c))}</b></td><td class="r">${cr(x.spend)}</td>${x.priced ? `<td class="r ${k.vs_fy > 0 ? 'up' : 'down'}">${pct(k.vs_fy, 1)}</td><td class="r">${cr(x.spend * k.vs_fy, 1)}</td>` : '<td class="r mute" colspan="2">no free price</td>'}<td><span class="pill"><i class="sw s-${x.hedge}"></i>${h.name || 'None'}</span></td><td class="r">${h.how === 'measured' ? pct(h.oos) : h.how === 'index' ? 'Tracks it' : ''}</td><td>${doNext(x)}</td></tr>`; }).join('')}</tbody></table></div></section>
    <section class="half"><div class="panel block"><h3>Do investors agree?</h3><p>${verdict}</p>${T.skip ? '' : `<dl class="dl"><dt>Reaction to a 10% rise in its basket</dt><dd class="num">${pct(T.beta * .1, 1, 1)}</dd><dt>Strength of evidence (t)</dt><dd class="num">${num(T.t, 1)}</dd><dt>Weeks tested</dt><dd class="num">${T.n}</dd></dl>`}</div>
      <div class="panel block"><h3>Where these numbers come from</h3><p>${esc(c.basis)}</p><p class="note"><b>${REACH[c.reach]}.</b> ${esc(c.reach_why)}. This is our judgement. Input shares are our estimates from annual reports, not company figures. Revenue and EBITDA: ${esc(c.fin_src || 'none')}${c.fy_end ? ', year to ' + day(c.fy_end) : ''}.</p></div></section>
  </div>`;
  $('#pr', root).onclick = () => print();
  $('#csv', root).onclick = () => csv(`risk-radar-${c.id}.csv`, ['Input', 'Yearly spend FY26 (Rs cr, estimate)', 'Price vs FY26', 'Best contract', 'Variance removed out of sample', 'Verdict', 'Next step'], c.inputs.map(x => [nm(x.c), x.spend, x.priced ? M.markets[x.c].vs_fy : '', M.hedge[x.c].name || '', M.hedge[x.c].oos ?? '', STATUS[x.hedge].t, doNext(x)]));
  $('table', root).addEventListener('click', e => { const r = e.target.closest('tr[data-go]'); if (r) location.hash = r.dataset.go; });
  if (!live || c.outputs.length) return;
  // simulator
  const box = $('#den', root), base = Array.from(E.losses(c)).sort((a, b) => a - b), q0 = Engine.quantile(base, .001), hi = Engine.quantile(base, .985), lo = q0 - (hi - q0) * .05, n = 90, H = 270, W = box.clientWidth, d0 = density(base, lo, hi, n), top = Math.max(...d0) * 1.55;
  const X = v => 6 + (v - lo) / (hi - lo) * (W - 12), Y = v => H - 34 - Math.min(1, v / top) * (H - 62), line = d => path(Array.from(d, (v, i) => [X(lo + (i + .5) * (hi - lo) / n), Y(v)]));
  const area = d => line(d) + `L${X(hi)} ${Y(0)}L${X(lo)} ${Y(0)}Z`;
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="Range of extra yearly input cost with and without your hedge">${ticks(lo, hi, W < 500 ? 4 : 6).filter(v => X(v) > 34 && X(v) < W - 40).map(v => `<line class="grid" x1="${X(v)}" x2="${X(v)}" y1="24" y2="${Y(0)}" ${Math.abs(v) < 1e-6 ? 'style="stroke:var(--line2)"' : ''}/><text class="ax" x="${X(v)}" y="${H - 14}" text-anchor="middle">${v ? cr(v, 1) : "today's cost"}</text>`).join('')}<path id="dA" d="${area(d0)}" fill="var(--works)" opacity=".3"/><path id="dL" d="${line(d0)}" fill="none" stroke="var(--works)" stroke-width="2.4"/><path d="${line(d0)}" fill="none" stroke="var(--ink3)" stroke-width="1.5" stroke-dasharray="3 4"/><g id="mk"><line y1="24" y2="${Y(0)}" stroke="var(--none)" stroke-width="2"/><text y="16" font-size="12.5" font-weight="640" text-anchor="middle">Bad year</text></g></svg>`;
  let cur = d0, b95 = Engine.quantile(base, .95), at = b95, stop = 0;
  const place = v => { $('#mk line', box).setAttribute('x1', X(v)); $('#mk line', box).setAttribute('x2', X(v)); $('#mk text', box).setAttribute('x', clamp(X(v), 32, W - 32)); };
  place(at);
  const run = () => {
    const s = Array.from(E.losses(c, { cover, indexed, pass })).sort((a, b) => a - b), d = density(s, lo, hi, n), p = Engine.quantile(s, .95), good = Engine.quantile(s, .05), f = cur, a0 = at, me = ++stop;
    tween(320, k => { if (me !== stop) return; const z = Float64Array.from(d, (v, i) => f[i] + (v - f[i]) * k); cur = z; at = a0 + (p - a0) * k; $('#dA', box).setAttribute('d', area(z)); $('#dL', box).setAttribute('d', line(z)); place(at); });
    const lots = hedgeable.map(x => cover[x.c] ? lotsFor(x, cover[x.c], indexed[x.c]) : null).filter(Boolean);
    $('#res', root).innerHTML = `<div><b>${cr(p, 1)}</b><span>bad year, against today${p < b95 - 1 ? `, down from ${cr(b95)}` : ''}</span></div><div><b class="down">${cr(good, 1)}</b><span>good year</span></div>${p < b95 - 1 ? `<div><b>${pct(1 - p / b95)}</b><span>of the bad year removed</span></div>` : ''}${lots.length ? `<div><b>${lots.map(l => num(l.lots)).join(' + ')}</b><span>lots a year of ${lots.map(l => `${l.name} (${l.lot})`).join(', ')}</span></div>` : ''}`;
  };
  $$('.sl', root).forEach(s => {
    const r = $('input[type=range]', s), ck = $('input[type=checkbox]', s), o = $('[data-o]', s), l = $('[data-l]', s), k = s.dataset.c, h = k && M.hedge[k];
    const say = () => { if (l) l.textContent = h.how === 'index' ? 'Priced off the same benchmark, so it tracks.' : indexed[k] ? 'No gap between your price and the contract.' : `Removed ${pct(h.oos)} of the variance in average Indian prices.`; };
    say();
    r.addEventListener('input', () => { r.style.setProperty('--p', r.value + '%'); o.textContent = r.value + '%'; if (k) cover[k] = r.value / 100; else pass = r.value / 100; run(); });
    ck && ck.addEventListener('change', () => { indexed[k] = ck.checked; say(); run(); });
  });
  run();
}
