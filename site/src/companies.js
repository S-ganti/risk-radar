// ---------------------------------------------------------------- companies --
const canHedge = c => (c.by_hedge.works + c.by_hedge.partly) / c.spend;

// The same circles in two arrangements. They keep their identity, so a change of view moves them.
function pack(items, gap = 2) {          // tight cluster around 0,0, largest first
  const out = [], hit = (x, y, r) => out.some(o => Math.hypot(o.x - x, o.y - y) < o.r + r + gap - .01);
  for (const it of items) {
    const r = it.r; if (!out.length) { out.push({ ...it, x: 0, y: 0 }); continue; }
    let best = null; const c = out.reduce((a, o) => [a[0] + o.x * o.r * o.r, a[1] + o.y * o.r * o.r, a[2] + o.r * o.r], [0, 0, 0]), cx = c[0] / c[2], cy = c[1] / c[2];
    const seek = (x, y) => { if (!hit(x, y, r)) { const d = Math.hypot(x - cx, (y - cy) * 1.15); if (!best || d < best[2]) best = [x, y, d]; } };
    for (const o of out) for (let k = 0; k < 24; k++) seek(o.x + (o.r + r + gap) * Math.cos(k * Math.PI / 12), o.y + (o.r + r + gap) * Math.sin(k * Math.PI / 12));
    out.push({ ...it, x: best[0], y: best[1] });
  }
  return out;
}
const REACHC = { absorbs: 'var(--none)', late: 'var(--barely)', sells: 'var(--works)', through: 'transparent' };
function bubbles(el) {
  const W = el.clientWidth, small = W < 700, nodes = new Map();
  el.innerHTML = `<svg width="100%" role="img" aria-label="Companies as circles sized by yearly input spend"><g class="bg"></g><g class="nodes"></g><g class="labs"></g></svg>`;
  const svg = $('svg', el), bg = $('.bg', el), box = $('.nodes', el), labs = $('.labs', el), rad = c => clamp(Math.sqrt(c.spend) / (small ? 30 : 19), 5, small ? 26 : 40);
  const tipOf = c => `<b>${esc(c.name)}</b>${REACH[c.reach]}. ${c.year ? `Bad year: ${cr(c.year.p95, 1)}${c.eb_flag ? '' : `, ${pct(c.year.p95 / c.ebitda)} of EBITDA`}. ` : 'No rupee figure. '}${pct(canHedge(c))} of ${cr(c.spend)} can be hedged.`;
  return (list, mode) => {
    const all = list.filter(c => c.spend).map(c => ({ c, r: rad(c) })); let P, H;
    if (mode === 'map') {
      H = small ? 420 : 540; const m = { l: 50, r: 22, t: 16, b: 46 }, pts = all.filter(p => p.c.year && p.c.year.p95 > 0 && !p.c.eb_flag), yv = p => p.c.year.p95 / p.c.ebitda, lo = Math.log10(.008), hi = Math.log10(Math.max(6, ...pts.map(p => yv(p) * 1.3)));
      const X = v => m.l + 14 + v * (W - m.l - m.r - 28), Y = v => m.t + (hi - Math.log10(Math.max(.009, v))) / (hi - lo) * (H - m.t - m.b);
      P = pts.map(p => ({ ...p, x: X(canHedge(p.c)), y: Y(yv(p)) }));
      bg.innerHTML = `<rect x="${m.l}" y="${m.t}" width="${(W - m.l - m.r) * .36}" height="${Y(.3) - m.t}" fill="var(--none)" opacity=".06" rx="8"/><text class="ax" x="${m.l + 12}" y="${m.t + 20}" style="fill:var(--up)!important;font-weight:600">Large hit, little to hedge with</text>`
        + [.01, .03, .1, .3, 1, 3].filter(v => Math.log10(v) < hi).map(v => `<line class="grid" x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}"/><text class="ax" x="${m.l - 8}" y="${Y(v) + 4}" text-anchor="end">${pct(v, 0, 0)}</text>`).join('')
        + [0, .25, .5, .75, 1].map(v => `<text class="ax" x="${X(v)}" y="${H - 26}" text-anchor="middle">${pct(v, 0, 0)}</text>`).join('') + `<text class="ax" x="${X(.5)}" y="${H - 6}" text-anchor="middle">${small ? 'Share of spend that can be hedged' : 'Share of input spend with a full or partial hedge'}</text>`;
    } else {
      const by = {}; all.forEach(p => (by[p.c.group] ||= []).push(p)); const G = Object.entries(by).map(([g, L]) => ({ g, L: pack(L.sort((a, b) => b.r - a.r)), v: sum(L, p => p.c.spend) })).sort((a, b) => b.v - a.v);
      const cols = small ? 2 : W < 1000 ? 3 : 4, cw = W / cols, rows = [], wide = Math.max(...G.map(q => Math.max(...q.L.map(p => p.x + p.r)) - Math.min(...q.L.map(p => p.x - p.r)))), k = clamp(cw * (small ? .9 : .84) / wide, .5, 3);   // one scale for every sector, so sizes still compare
      G.forEach(q => q.L.forEach(p => { p.x *= k; p.y *= k; p.r *= k; })); G.forEach((q, i) => (rows[Math.floor(i / cols)] ||= []).push(q)); P = []; let y = 0; bg.innerHTML = '';
      for (const row of rows) {
        const ext = row.map(q => ({ t: Math.min(...q.L.map(p => p.y - p.r)), b: Math.max(...q.L.map(p => p.y + p.r)), l: Math.min(...q.L.map(p => p.x - p.r)), r: Math.max(...q.L.map(p => p.x + p.r)) })), rh = Math.max(...ext.map(e => e.b - e.t));
        row.forEach((q, i) => { const cx = cw * (i + .5) - (ext[i].l + ext[i].r) / 2, cy = y + rh / 2 + 14 - (ext[i].t + ext[i].b) / 2; q.L.forEach(p => P.push({ ...p, x: cx + p.x, y: cy + p.y })); bg.innerHTML += `<text x="${cw * (i + .5)}" y="${y + rh + 42}" text-anchor="middle" font-size="${small ? 12.5 : 14}" font-weight="640">${esc(q.g)}</text><text class="ax" x="${cw * (i + .5)}" y="${y + rh + 60}" text-anchor="middle">${cr(q.v)}</text>`; });
        y += rh + 88;
      }
      H = y - 10;
    }
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('height', H); const seen = new Set();
    P.forEach((p, i) => {
      seen.add(p.c.id); let n = nodes.get(p.c.id);
      if (!n) { n = document.createElementNS('http://www.w3.org/2000/svg', 'a'); n.setAttribute('href', '#/company/' + p.c.id); n.dataset.tip = tipOf(p.c); n.innerHTML = `<circle fill="${REACHC[p.c.reach]}" fill-opacity=".8" stroke="${p.c.reach === 'through' ? 'var(--ink3)' : 'var(--ground)'}" stroke-width="1.5"/>`; n.setAttribute('aria-label', p.c.name); n.setAttribute('class', 'bub'); n.style.opacity = 0; n.style.transform = `translate(${p.x}px,${H / 2}px)`; box.appendChild(n); nodes.set(p.c.id, n); n.getBoundingClientRect(); }
      n.firstChild.style.r = p.r + 'px'; n.style.transitionDelay = n.firstChild.style.transitionDelay = Math.min(i * 6, 240) + 'ms'; n.style.opacity = 1; n.style.transform = `translate(${p.x}px,${p.y}px)`; n.style.pointerEvents = '';
    });
    for (const [id, n] of nodes) if (!seen.has(id)) { n.style.opacity = 0; n.style.pointerEvents = 'none'; nodes.delete(id); setTimeout(() => n.remove(), 700); }
    // Labels go where they fit; the tooltip and the list below cover the rest.
    const boxes = P.map(p => [p.x - p.r, p.y - p.r, p.x + p.r, p.y + p.r, p.c.id]), out = [], tw = t => t.length * 7.1 + 3;
    for (const p of [...P].sort((a, b) => b.r - a.r)) {
      const lines = p.c.name.split(' ').reduce((L, w) => { const l = L.at(-1); l && tw(l + ' ' + w) < p.r * 1.75 ? L[L.length - 1] = l + ' ' + w : L.push(w); return L; }, []);
      if (Math.max(...lines.map(tw)) < p.r * (lines.length > 2 ? 1.6 : 1.8) && lines.length * 15 < p.r * 1.6) { out.push(`<text text-anchor="middle" class="bl in ${p.c.reach}">${lines.map((l, i) => `<tspan x="${p.x}" y="${p.y + 4 + (i - (lines.length - 1) / 2) * 14.5}">${esc(l)}</tspan>`).join('')}</text>`); continue; }
      if (mode !== 'map') continue; const w = tw(p.c.name);
      for (const [dx, dy, an] of [[p.r + 5, 4, 'start'], [-p.r - 5, 4, 'end'], [0, -p.r - 6, 'middle'], [0, p.r + 14, 'middle']]) {
        const x = p.x + dx, y = p.y + dy, x0 = an === 'start' ? x : an === 'end' ? x - w : x - w / 2, b = [x0, y - 11, x0 + w, y + 3]; if (b[0] < 46 || b[2] > W - 2 || b[1] < 4 || boxes.some(o => o[4] !== p.c.id && b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) continue;
        boxes.push(b); out.push(`<text x="${x}" y="${y}" text-anchor="${an}" class="bl">${esc(p.c.name)}</text>`); break;
      }
    }
    labs.style.opacity = 0; labs.innerHTML = out.join(''); setTimeout(() => labs.style.opacity = 1, quiet() ? 0 : 520);
  };
}

// One hundred possible years, one dot each, stacked where they land. Dots keep their rank,
// so a hedge visibly drags the expensive years back towards today's cost.
function yearDots(el, { h = 290 } = {}) {
  const N = 100, W = el.clientWidth, ns = 'http://www.w3.org/2000/svg', l = 8, r = 8, base = h - 30, top = 34;
  el.innerHTML = `<svg viewBox="0 0 ${W} ${h}" width="100%" height="${h}" role="img"><g class="axg"></g><g class="ref"></g><g class="dots"></g><g class="mk"><line y1="${top - 8}" y2="${base}" stroke="var(--none)" stroke-width="2"/><text y="15" text-anchor="middle" font-size="13" font-weight="640"></text></g></svg>`;
  const svg = $('svg', el), box = $('.dots', el), mk = $('.mk', el), dots = Array.from({ length: N }, () => { const c = document.createElementNS(ns, 'circle'); c.style.transform = `translate(${W / 2}px,-10px)`; box.appendChild(c); return c; }); let first = true;
  const stack = (q, X, d) => { const n = {}, out = []; for (const v of q) { const b = Math.floor((clamp(X(v), l + d / 2, W - r - d / 2) - l) / d); out.push([l + (b + .5) * d, n[b] = (n[b] || 0) + 1]); } return [out, Math.max(...Object.values(n))]; };
  return (s, o = {}) => {                 // s: sorted losses; o.base: sorted losses with no hedge; o.fmt
    const b = o.base || s, qs = a => Array.from({ length: N }, (_, i) => Engine.quantile(a, (i + .5) / N)), q0 = qs(b), q = o.base ? qs(s) : q0, lo0 = Math.min(q0[0], 0), hi0 = Math.max(q0[N - 1], 0), pad = (hi0 - lo0) * .04 || 1, lo = lo0 - pad, hi = hi0 + pad, X = v => l + (v - lo) / (hi - lo) * (W - l - r);
    let d = clamp(W / 28, 11, 24); while (d > 4 && stack(q0, X, d)[1] * d > (base - top) * .78) d -= .5;   // head room for a hedge to pile them higher
    const [p, m] = stack(q, X, d), sq = Math.min(1, (base - top) / (m * d)), p95 = Engine.quantile(s, .95), b95 = Engine.quantile(b, .95);
    dots.forEach((c, i) => { const v = q[i]; c.setAttribute('r', d * .42); c.style.transitionDelay = first ? i * 7 + 'ms' : '0ms'; c.style.fill = i >= 95 ? 'var(--none)' : v > 0 ? 'var(--barely)' : 'var(--partly)'; c.style.transform = `translate(${p[i][0]}px,${base - 2 - (p[i][1] - .5) * d * sq}px)`; });
    const T = ticks(lo, hi, W < 460 ? 3 : 6).filter(v => X(v) > 30 && X(v) < W - 34 && (!v || Math.abs(X(v) - X(0)) > 62));
    $('.axg', el).innerHTML = `<line x1="${l}" x2="${W - r}" y1="${base}" y2="${base}" stroke="var(--line2)"/><line x1="${X(0)}" x2="${X(0)}" y1="${top}" y2="${base + 5}" stroke="var(--ink3)" stroke-dasharray="2 4"/>` + T.filter(v => v).map(v => `<text class="ax" x="${X(v)}" y="${h - 9}" text-anchor="middle">${cr(v, 1)}</text>`).join('') + `<text x="${clamp(X(0), 40, W - 40)}" y="${h - 9}" text-anchor="middle" font-size="12.5" font-weight="600">today's cost</text>`;
    $('.ref', el).innerHTML = o.base && b95 - p95 > (hi - lo) * .02 ? `<line x1="${X(b95)}" x2="${X(b95)}" y1="${top}" y2="${base}" stroke="var(--ink3)" stroke-width="1.5" stroke-dasharray="3 4"/><text class="ax" x="${clamp(X(b95), 40, W - 44)}" y="${top - 4}" text-anchor="middle">no hedge</text>` : '';
    const mx = clamp(X(p95), l, W - r); $('line', mk).style.transform = `translateX(${mx}px)`; const t = $('text', mk); t.textContent = `Bad year ${cr(p95, 1)}`; t.style.transform = `translateX(${clamp(mx, 72, W - 72)}px)`;
    const up = q.filter(v => v > 0).length; svg.setAttribute('aria-label', `${up} of 100 possible years cost more than today. Five cost more than ${cr(p95, 1)} extra.`); first = false; return { up, p95, b95 };
  };
}
const sorted = a => Array.from(a).sort((x, y) => x - y);

// Input mix as one bar. Width is spend, colour is the hedge verdict.
const ingot = (c, link = true) => `<div class="ingot">${c.inputs.map((x, i) => { const w = x.spend / c.spend, tag = link ? 'a' : 'div'; return `<${tag} class="tile s-${x.hedge}" data-i="${i}" ${link ? `href="#/market/${x.c}"` : ''} style="flex:${x.spend} 1 0" data-tip="${esc(`<b>${nm(x.c)}</b>${cr(x.spend)}, ${pct(w)} of input spend${x.priced ? `<br>${pct(M.markets[x.c].vs_fy, 1)} against ${M.fy}` : '<br>No free price'}<br>${STATUS[x.hedge].t}${M.hedge[x.c].name ? ': ' + M.hedge[x.c].name : ''}`)}">${w > .075 || innerWidth < 860 ? `<b>${esc(nm(x.c))}</b><span class="num">${pct(w)}</span>` : ''}</${tag}>`; }).join('')}</div>`;

// Preview beside the ranking on the overview.
function peekCard(el) {
  let cur = null, dots = null;
  return c => {
    if (!c || c === cur) return; cur = c;
    if (!dots) { el.innerHTML = '<h3></h3><p class="note" data-w></p><div data-m></div><p class="note" data-h></p><div data-d></div><a class="btn" data-a></a>'; dots = yearDots($('[data-d]', el), { h: 210 }); }
    $('h3', el).textContent = c.name; $('[data-w]', el).textContent = `${REACH[c.reach]}. Mostly ${lower(nm(mover(c).c))}, ${pct(M.markets[mover(c).c].vs_fy, 1)} against ${M.fy}.`;
    $('[data-m]', el).innerHTML = ingot(c); const r = dots(sorted(E.losses(c)));
    $('[data-h]', el).textContent = `${pct(canHedge(c))} of its spend can be hedged. In ${r.up} of 100 possible years its bill rises from here.`;
    const a = $('[data-a]', el); a.href = '#/company/' + c.id; a.textContent = 'Open ' + (c.name.length > 22 ? 'company' : c.name);
  };
}

// -- a reader's own figures ----------------------------------------------------
// rows: [[input id, yearly spend in Rs crore]]. Everything stays in this browser.
function makeCo(rows, ebitda, was = {}) {
  const inputs = rows.filter(r => M.hedge[r[0]] && r[1] > 0).map(([c, spend]) => ({ c, spend, priced: !!M.sim.ret[c], hedge: M.hedge[c].status })), spend = sum(inputs, x => x.spend), ok = inputs.filter(x => x.priced);
  const o = { reach: 'absorbs', reach_why: 'You entered these figures', outputs: [], name: 'Your company', test: { skip: 'these are your own figures' }, ...was, inputs, spend, ebitda: ebitda || 0, eb_flag: ebitda > 0 ? undefined : 'Add EBITDA to see these as a share of it.', by_hedge: Object.fromEntries(ORDER.map(s => [s, sum(inputs.filter(x => x.hedge === s), x => x.spend)])), own: true };
  o.outputs = o.outputs || []; o.sales_now = o.sales_now || 0; o.bill_now = sum(ok, x => x.spend * M.markets[x.c].vs_fy); o.cover = spend ? sum(ok, x => x.spend) / spend : 0; o.year = null; o.no_rupee = spend ? 'None of these inputs has a price we can use.' : 'Add an input to start.';
  if (ok.length) { const s = sorted(E.losses(o)); o.year = { p5: Engine.quantile(s, .05), p95: Engine.quantile(s, .95) }; o.no_rupee = undefined; }
  return o;
}
const ownRead = id => { try { const o = JSON.parse(store.get('rr-own') || '{}')[id]; return o && Array.isArray(o.r) ? { e: +o.e || 0, r: o.r.filter(r => M.hedge[r[0]]).map(r => [r[0], Math.max(0, +r[1] || 0)]).slice(0, 14) } : null; } catch (e) { return null; } };
const ownWrite = (id, v) => { let a = {}; try { a = JSON.parse(store.get('rr-own') || '{}'); } catch (e) { /* start again */ } v ? a[id] = v : delete a[id]; store.set('rr-own', JSON.stringify(a)); };
const inputChoices = () => { const used = new Set(M.companies.flatMap(c => (c.inputs || []).map(i => i.c))); return Object.keys(M.sheet).filter(c => used.has(c) || M.sim.ret[c]).map(c => [c, nm(c)]).sort((a, b) => a[1].localeCompare(b[1])); };
function mixEdit(el, data, change, more = '') {          // data: { e, r }
  const all = inputChoices();
  const draw = () => {
    el.innerHTML = `<div class="mix"><div class="mixl"><div class="mixh"><span>Input</span><span>Spend a year, ₹ crore</span><span></span></div>${data.r.map((r, i) => `<div class="mixr" data-i="${i}"><select aria-label="Input ${i + 1}">${all.map(([c, n]) => `<option value="${c}" ${c === r[0] ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select><input type="number" min="0" step="any" value="${+(+r[1]).toFixed(1)}" aria-label="Yearly spend on ${esc(nm(r[0]))}, rupees crore"><button type="button" class="ico" aria-label="Remove ${esc(nm(r[0]))}">${icon('x')}</button></div>`).join('')}
      <button type="button" class="btn quiet" data-add ${data.r.length >= 14 ? 'disabled' : ''}>${icon('plus')}Add an input</button></div><div class="mixf"><label>EBITDA a year, ₹ crore<input type="number" min="0" step="any" data-e value="${data.e || ''}"></label>${more}</div></div>`;
  };
  draw();
  el.oninput = e => { const t = e.target, row = t.closest('.mixr'); if (t.matches('[data-e]')) data.e = Math.max(0, +t.value || 0); else if (row) { const r = data.r[row.dataset.i]; if (t.tagName === 'SELECT') r[0] = t.value; else r[1] = Math.max(0, +t.value || 0); } change(data); };
  el.onclick = e => { const b = e.target.closest('button'); if (!b) return; if ('add' in b.dataset) { const have = new Set(data.r.map(r => r[0])); data.r.push([(['copper', 'steel', 'plastics', 'crude', 'alum'].find(c => !have.has(c)) || all.find(a => !have.has(a[0]))[0]), 100]); } else data.r.splice(+b.closest('.mixr').dataset.i, 1); draw(); change(data); };
  return draw;
}

function testWord(c) {
  const t = c.test; if (t.skip) return 'Not tested';
  if (t.verdict === 'none') return 'No clear effect';
  return t.verdict === 'hurts' ? (c.reach === 'sells' ? 'Moves with its output price' : 'Falls when inputs rise') : 'Rises when inputs rise';
}
function viewCompanies(root) {
  let reach = 'carry', key = 'bill', dir = -1, q = '', view = 'map';
  const V = { name: c => c.name, spend: c => c.spend || 0, bill: c => c.year ? c.bill_now - (c.sales_now || 0) : -1e12, bad: c => c.year ? c.year.p95 : -1e12, eb: c => c.year && !c.eb_flag ? c.year.p95 / c.ebitda : -1e12, hedge: c => c.spend ? canHedge(c) : 0 };
  root.innerHTML = `<div class="view"><section class="block"><header><div><h1>A bad year, company by company</h1><p id="scw"></p></div></header>
      <div class="bar">${seg('view', [['map', 'Risk map'], ['sector', 'By sector']], view, 'Arrangement')}${seg('reach', [['carry', 'Carry the cost'], ['sells', 'Sell it'], ['through', 'Pass it on'], ['all', 'All']], reach, 'Which companies')}<a class="btn quiet" href="#/company/own">${icon('plus')}Enter your own company</a></div>
      <div id="sc"></div><div class="key"><span><i class="sw rnd" style="--c:var(--none)"></i>Absorbs price rises</span><span><i class="sw rnd" style="--c:var(--barely)"></i>Passes them on late</span><span><i class="sw rnd" style="--c:var(--works)"></i>Sells the commodity</span><span><i class="sw rnd" style="--c:transparent;border:1.5px solid var(--ink3)"></i>Passes them through</span><span id="scn"></span></div></section>
    <section class="block"><header><div><h2>The full list</h2></div><div class="bar"><input type="search" id="q" placeholder="Filter by name or sector" aria-label="Filter companies"><button class="btn quiet" id="dl">${icon('download-simple')}Download CSV</button></div></header><div class="panel scroll" style="padding:4px 10px"><table id="tb"></table></div></section></div>`;
  const pickR = c => reach === 'all' || (reach === 'carry' ? bears(c) : c.reach === reach), list = () => M.companies.filter(c => pickR(c) && (!q || (c.name + c.sector + c.group).toLowerCase().includes(q))).sort((a, b) => { const x = V[key](a), y = V[key](b); return (x > y ? 1 : x < y ? -1 : 0) * dir; });
  const heads = [['name', 'Company'], ['spend', 'Input spend, ' + M.fy, 1], ['bill', 'Change since last year', 1], ['bad', 'Bad year', 1], ['eb', 'of EBITDA', 1], ['hedge', 'Can be hedged', 1]];
  const table = () => { $('#tb', root).innerHTML = `<thead><tr>${heads.map(([k, t, r]) => `<th class="${r ? 'r' : ''}" ${k === key ? `aria-sort="${dir < 0 ? 'descending' : 'ascending'}"` : ''}><button data-k="${k}">${t}${k === key ? (dir < 0 ? ' ↓' : ' ↑') : ''}</button></th>`).join('')}<th>Share price test</th></tr></thead><tbody>${list().map(c => `<tr data-go="#/company/${c.id}"><td><a href="#/company/${c.id}" style="color:inherit;font-weight:600;text-decoration:none">${esc(c.name)}</a><br><span class="mute" style="font-size:.86rem">${esc(c.sector)}</span></td><td class="r">${c.spend ? cr(c.spend) : ''}</td>${c.year ? `<td class="r ${V.bill(c) > 0 ? 'up' : 'down'}">${cr(V.bill(c), 1)}</td><td class="r">${cr(c.year.p95)}</td><td class="r">${c.eb_flag ? 'check' : pct(c.year.p95 / c.ebitda)}</td>` : `<td class="r mute" colspan="3">${c.no_rupee.startsWith('Only') ? 'Too few prices' : 'Held out'}</td>`}<td class="r">${c.spend ? pct(canHedge(c)) : ''}</td><td>${testWord(c)}</td></tr>`).join('')}</tbody>`; };
  const bub = bubbles($('#sc', root)), all = () => { bub(M.companies.filter(pickR), view); $('#scw', root).textContent = view === 'map' ? 'Top left is the uncomfortable corner: a large hit, and little that an exchange can do about it.' : 'Colour shows who ends up paying when an input price rises.'; $('#scn', root).textContent = view === 'map' ? 'Circle size is yearly input spend. Height is a bad year as a share of EBITDA, on a log scale.' : 'Circle size is yearly input spend.'; };
  all(); table(); onSeg(root, 'reach', v => { reach = v; all(); table(); }); onSeg(root, 'view', v => { view = v; all(); });
  $('#q', root).addEventListener('input', e => { q = e.target.value.trim().toLowerCase(); table(); });
  $('#tb', root).addEventListener('click', e => { const b = e.target.closest('th button'); if (b) { if (key === b.dataset.k) dir = -dir; else { key = b.dataset.k; dir = key === 'name' ? 1 : -1; } table(); return; } const r = e.target.closest('tr[data-go]'); if (r) location.hash = r.dataset.go; });
  $('#dl', root).addEventListener('click', () => csv('risk-radar-companies.csv', ['Company', 'Sector', 'How price changes reach profit', 'Input spend FY26 (Rs cr)', 'Net change since last year (Rs cr)', 'Bad year (Rs cr)', 'EBITDA FY26 (Rs cr)', 'Share hedgeable', 'Share price test', 'Note'], list().map(c => [c.name, c.sector, REACH[c.reach], c.spend, c.year ? V.bill(c) : '', c.year ? c.year.p95 : '', c.ebitda, c.spend ? canHedge(c).toFixed(3) : '', testWord(c), c.no_rupee || c.eb_flag || ''])));
}

function companySentence(c) {
  const top = [...c.inputs].sort((a, b) => b.spend - a.spend)[0], h = M.hedge[top.c], share = top.spend / c.spend, d = c.year ? c.bill_now : 0;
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
  const own = id === 'own', src = own ? { id: 'own', name: 'Your company', group: 'Your figures', reach: 'absorbs', reach_why: 'We assume you absorb price rises until you say otherwise with the slider', basis: 'You typed these figures. They are kept in this browser and sent nowhere.', test: { skip: 'these are your own figures' }, outputs: [], inputs: [] } : CO[id];
  if (!src) { root.innerHTML = '<p class="loading">No company with that name. <a href="#/companies">See all 75</a>.</p>'; return; }
  let data = ownRead(id), edit = own, sample = own && !data, c = data ? makeCo(data.r, data.e, { ...src }) : own ? null : src;
  if (own && !data) { data = { e: 1000, r: [['steel', 1200], ['copper', 400], ['plastics', 300]] }; c = makeCo(data.r, data.e, { ...src }); }
  const T = src.test, cover = {}, indexed = {}; let pass = 0;
  const verdict = T.skip ? `Not run: ${T.skip}.` : T.verdict === 'none' ? `Over ${T.n} weeks, the shares show no reliable reaction to the price of its own basket. The effect may be small, passed on, or already hedged.` :
    T.verdict === 'hurts' ? (src.reach === 'through' ? `The shares fall when its basket gets dearer, even though costs are meant to pass through. Investors do not believe the pass-through is complete.` : src.reach === 'sells' ? 'The shares follow the price of what it sells, as the cost map says they should.' : 'The shares fall in weeks when its own basket gets dearer, after allowing for the market. Investors agree with the cost map.') : 'The shares rise when its basket gets dearer, the opposite of what the cost map implies. Treat the rupee figures with care.';
  root.innerHTML = `<div class="view">
    <section class="block"><header><div><p class="noprint"><a href="#/companies">All companies</a></p><h1>${esc(src.name)}</h1><p class="lead" id="sen"></p></div><div class="bar noprint">${own ? '' : icoBtn('pinc', 'push-pin', 'Pin to my board')}${icoBtn('csv', 'download-simple', 'Download CSV')}${icoBtn('pr', 'printer', 'Print this page')}</div></header><div id="facts"></div></section>
    <section class="block"><header><div><h2>What it buys</h2><p>Width is yearly spend. Colour is how well the best available contract has worked.</p></div><div class="bar noprint"><span class="flag" id="mineflag" hidden>Your figures</span><button type="button" class="btn quiet" id="reset" hidden>${icon('arrow-counter-clockwise')}Back to our estimates</button><button type="button" class="btn quiet" id="edit" aria-expanded="false">${icon('sliders-horizontal')}Use your own figures</button></div></header>
      <div id="bar"></div><div id="ky"></div><div class="panel" id="ed" hidden></div></section>
    <section class="block" id="try"><header><div><h2>One hundred possible years</h2><p>Each dot is one way the next 12 months could go, drawn from what these prices really did together since ${day(M.sim.months[0])}. Move a slider and every year is recalculated here.</p></div></header>
      <div class="two"><div class="stick"><div id="dots"></div><div class="result" id="res"></div></div><div class="panel sliders noprint" id="sls"></div></div></section>
    <section class="block"><header><div><h2>What to do about each input</h2></div></header><div class="panel scroll" style="padding:4px 10px"><table id="todo"></table></div></section>
    <section class="half"><div class="block"><h3>Do investors agree?</h3><p>${verdict}</p>${T.skip ? '' : `<dl class="dl"><dt>Reaction to a 10% rise in its basket</dt><dd class="num">${pct(T.beta * .1, 1, 1)}</dd><dt>Strength of evidence (t)</dt><dd class="num">${num(T.t, 1)}</dd><dt>Weeks tested</dt><dd class="num">${T.n}</dd></dl>`}</div>
      <div class="block"><h3>Where these numbers come from</h3><p>${esc(src.basis)}</p><p class="note"><b>${REACH[src.reach]}.</b> ${esc(src.reach_why)}. ${own ? '' : `This is our judgement. Input shares are our estimates from annual reports, not company figures. Revenue and EBITDA: ${esc(src.fin_src || 'none')}${src.fy_end ? ', year to ' + day(src.fy_end) : ''}.`}</p></div></section>
  </div>`;
  let draw = null, base = null;
  const canTry = () => c.year && !c.outputs.length;
  const hedgeable = () => c.inputs.filter(x => x.priced && M.hedge[x.c].i && M.hedge[x.c].status !== 'barely').slice(0, 5);
  const run = () => {
    const s = sorted(E.losses(c, canTry() ? { cover, indexed, pass } : {})), r = draw(s, { base }), good = Engine.quantile(s, .05), less = r.p95 < r.b95 - 1, lots = canTry() ? hedgeable().map(x => cover[x.c] ? lotsFor(x, cover[x.c], indexed[x.c]) : null).filter(Boolean) : [];
    $('#res', root).innerHTML = `<div><b>${r.up} of 100</b><span>years cost more than today</span></div><div><b>${cr(r.p95, 1)}</b><span>a bad year${less ? `, down from ${cr(r.b95)}` : ', beaten by the red dots'}</span></div><div><b class="down">${cr(good, 1)}</b><span>a good year</span></div>${lots.length ? `<p class="note">Contracts needed over the year: ${lots.map(l => `<b>${num(l.lots)}</b> lots of ${l.name} (${l.lot})`).join(', ')}.</p>` : ''}`;
  };
  const sliders = () => {
    const H = hedgeable(); for (const k in cover) if (!H.some(x => x.c === k)) delete cover[k];
    $('#sls', root).innerHTML = !canTry() ? `<h3>${c.outputs.length ? 'It sells what it buys' : 'Nothing to slide'}</h3><p class="note">${c.outputs.length ? 'These years already net off what it earns when prices rise. A hedge on the buying side alone would add risk, so there are no sliders here.' : 'None of the inputs has a price we can use.'}</p>` : (H.map(x => { const h = M.hedge[x.c], v = Math.round((cover[x.c] || 0) * 100); return `<div class="sl" data-c="${x.c}"><div class="hd"><span>Hedge ${lower(nm(x.c))}</span><span class="num" data-o>${v}%</span></div><input type="range" min="0" max="100" step="5" value="${v}" aria-label="Share of ${esc(nm(x.c))} hedged with ${esc(h.name)}" style="--fillc:var(--${h.status});--p:${v}%"><span class="sub">${h.name}. <span data-l></span></span>${h.how === 'measured' ? `<label class="ck"><input type="checkbox" ${indexed[x.c] ? 'checked' : ''}>Our supplier invoices off this benchmark</label>` : ''}</div>`; }).join('') || '<p class="note">None of its inputs has a contract that helps, so there is nothing to hedge with. The levers here are contract terms.</p>')
      + `<div class="sl" data-pass><div class="hd"><span>Passed on to customers</span><span class="num" data-o>${Math.round(pass * 100)}%</span></div><input type="range" min="0" max="100" step="5" value="${pass * 100}" aria-label="Share of cost rises passed to customers" style="--fillc:var(--ink);--p:${pass * 100}%"><span class="sub">Your judgement. We have no reliable estimate, so it starts at zero.</span></div>`;
    $$('.sl', root).forEach(s => {
      const r = $('input[type=range]', s), ck = $('input[type=checkbox]', s), o = $('[data-o]', s), l = $('[data-l]', s), k = s.dataset.c, h = k && M.hedge[k];
      const say = () => { if (l) l.textContent = h.how === 'index' ? 'Priced off the same benchmark, so it tracks.' : indexed[k] ? 'No gap between your price and the contract.' : `Removed ${pct(h.oos)} of the variance in average Indian prices.`; }; say();
      r.addEventListener('input', () => { r.style.setProperty('--p', r.value + '%'); o.textContent = r.value + '%'; if (k) cover[k] = r.value / 100; else pass = r.value / 100; run(); });
      ck && ck.addEventListener('change', () => { indexed[k] = ck.checked; say(); run(); });
    });
  };
  const paint = () => {
    const live = c.year, mine = !!c.own;
    $('#sen', root).textContent = sample ? 'These are example figures. Change them below and the whole page follows. Nothing you type leaves this browser.' : c.inputs.length ? companySentence(c) : 'Add what you buy and what you spend on it. The figures stay in this browser.';
    $('#facts', root).innerHTML = live ? `<div class="facts"><div><b class="${c.bill_now >= 0 ? 'up' : 'down'}">${cr(c.bill_now, 1)}</b><span>input bill against ${M.fy}, same volumes${c.eb_flag ? '' : `. That is ${pct(Math.abs(c.bill_now / c.ebitda))} of EBITDA`}</span></div><div><b>${cr(c.year.p95)}</b><span>more again in a bad year, on top of today's prices${c.outputs.length ? ' and net of what it sells' : ''}. Costs ended above this about 1 time in ${oneIn()} in testing</span></div><div><b>${pct(canHedge(c))}</b><span>of its spend has a hedge that has worked, fully or partly</span></div></div>${c.eb_flag ? `<p class="note">${c.eb_flag}</p>` : ''}${mine && c.cover < .999 ? `<p class="note">${pct(1 - c.cover)} of this spend has no free price, so the rupee figures leave it out.</p>` : ''}` : `<div class="stop"><h3>No rupee figure${mine ? ' yet' : ' for this company'}</h3><p>${esc(c.no_rupee)}</p>${mine ? '' : '<p class="note">The spend split below still stands. We would rather leave the number out than fill the gap with a guess.</p>'}</div>`;
    $('#bar', root).innerHTML = c.inputs.length ? ingot(c, !edit) : ''; if (edit && c.inputs.length) grips();
    $('#ky', root).innerHTML = keyHTML([...new Set(c.inputs.map(x => x.hedge))].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)));
    $('#todo', root).innerHTML = `<thead><tr><th>Input</th><th class="r">Yearly spend</th><th class="r">Price vs ${M.fy}</th><th class="r">Changes the bill by</th><th>Best contract</th><th class="r">Variance removed</th><th>Next step</th></tr></thead><tbody>${c.inputs.map(x => { const h = M.hedge[x.c], k = M.markets[x.c]; return `<tr data-go="#/market/${x.c}"><td><b>${esc(nm(x.c))}</b></td><td class="r">${cr(x.spend)}</td>${x.priced ? `<td class="r ${k.vs_fy > 0 ? 'up' : 'down'}">${pct(k.vs_fy, 1)}</td><td class="r">${cr(x.spend * k.vs_fy, 1)}</td>` : '<td class="r mute" colspan="2">no free price</td>'}<td><span class="pill"><i class="sw s-${x.hedge}"></i>${h.name || 'None'}</span></td><td class="r">${h.how === 'measured' ? pct(h.oos) : h.how === 'index' ? 'Tracks it' : ''}</td><td>${doNext(x)}</td></tr>`; }).join('')}</tbody>`;
    $('#try', root).hidden = !live; $('#mineflag', root).hidden = !mine; $('#mineflag', root).textContent = sample ? 'Example figures' : 'Your figures'; $('#reset', root).hidden = !mine || own;
    if (live) { base = sorted(E.losses(c)); if (!draw) draw = yearDots($('#dots', root), { h: innerWidth < 860 ? 250 : 330 }); sliders(); run(); }
  };
  // Drag the edge between two inputs to move spend from one to the other.
  const grips = () => {
    const bar = $('.ingot', root); if (!bar || innerWidth < 860) return; const tiles = $$('.tile', bar);
    tiles.slice(0, -1).forEach((t, i) => {
      const g = document.createElement('i'); g.className = 'grip'; t.after(g); let x0, a0, b0;
      g.addEventListener('pointerdown', e => { g.setPointerCapture(e.pointerId); x0 = e.clientX; a0 = c.inputs[i].spend; b0 = c.inputs[i + 1].spend; e.preventDefault(); });
      g.addEventListener('pointermove', e => { if (x0 == null) return; const d = clamp((e.clientX - x0) / bar.clientWidth * c.spend, -a0 * .95, b0 * .95); tiles[i].style.flexGrow = a0 + d; tiles[i + 1].style.flexGrow = b0 - d; $$('.num', tiles[i]).forEach(n => n.textContent = pct((a0 + d) / c.spend)); $$('.num', tiles[i + 1]).forEach(n => n.textContent = pct((b0 - d) / c.spend)); g.d = d; });
      g.addEventListener('pointerup', () => { if (x0 == null) return; x0 = null; if (!g.d) return; const A = c.inputs[i].c, B = c.inputs[i + 1].c; data = data || seed(); data.r.find(r => r[0] === A)[1] = a0 + g.d; data.r.find(r => r[0] === B)[1] = b0 - g.d; apply(); redraw && redraw(); });
    });
  };
  const seed = () => ({ e: src.ebitda || 0, r: src.inputs.map(x => [x.c, x.spend]) });
  let redraw = null, wait;
  const apply = () => { sample = false; ownWrite(id, data); c = makeCo(data.r, data.e, { ...src }); paint(); };
  const open = v => { edit = v; const b = $('#edit', root), ed = $('#ed', root); ed.hidden = !v; b.setAttribute('aria-expanded', v); b.innerHTML = v ? icon('check') + 'Done' : icon('sliders-horizontal') + 'Use your own figures'; if (v) { data = data || seed(); redraw = mixEdit(ed, data, d => { data = d; clearTimeout(wait); wait = setTimeout(apply, 220); }, `<p class="note">${innerWidth < 860 ? '' : 'You can also drag the edges in the bar above to move spend from one input to the next. '}The figures stay in this browser.</p>`); } paint(); };
  $('#edit', root).onclick = () => open(!edit);
  $('#reset', root).onclick = () => { const old = data; ownWrite(id, null); data = null; c = src; edit ? open(true) : paint(); toast('Back to our estimates', 'Undo', () => { data = old; apply(); edit && open(true); }); };
  $('#pr', root).onclick = () => print(); if (!own) $('#pinc', root).onclick = () => pin('company', { id });
  $('#csv', root).onclick = () => csv(`risk-radar-${id}.csv`, ['Input', `Yearly spend (Rs cr, ${c.own ? 'your figure' : 'estimate'})`, 'Price vs FY26', 'Best contract', 'Variance removed out of sample', 'Verdict', 'Next step'], c.inputs.map(x => [nm(x.c), x.spend, x.priced ? M.markets[x.c].vs_fy : '', M.hedge[x.c].name || '', M.hedge[x.c].oos ?? '', STATUS[x.hedge].t, doNext(x)]));
  $('#todo', root).addEventListener('click', e => { const r = e.target.closest('tr[data-go]'); if (r) location.hash = r.dataset.go; });
  open(edit);
  return () => clearTimeout(wait);
}
