// ------------------------------------------------------------------- board --
// A page the reader builds from tiles. The saved form is small and versioned:
//   { v: 1, n: 'Board name', t: [{ k: 'price', w: 3, h: 1, o: { c: 'copper', y: '5' } }] }
// It is read from this browser or from a link someone sent, so clean() checks every
// field and drops what it does not know. Nothing past that point has to.
const GAP = 18, ROW = 350;
const CHOICE = {
  priced: () => priced(), any: () => inputChoices(), vs: () => [['', 'no comparison'], ...priced()],
  hedged: () => inputChoices().filter(c => M.hedge[c[0]].how === 'measured'),
  company: () => M.companies.map(c => [c.id, c.name]).sort((a, b) => a[1].localeCompare(b[1])), live: () => CHOICE.company().filter(c => CO[c[0]].year),
  years: () => [['2', '2 years'], ['5', '5 years'], ['0', 'all years']], when: () => [['now', 'since last year'], ['bad', 'in a bad year']], unit: () => [['cr', '₹ crore'], ['eb', '% of EBITDA']],
  group: () => [['carry', 'companies that carry the cost'], ['all', 'all 75 companies'], ...[...new Set(M.companies.filter(c => c.spend).map(c => c.group))].sort().map(g => [g, lower(g)])]
};
// title: words with {field} where a menu goes. d: default values. draw returns an optional stop function.
const TILES = {
  river: { name: 'Money flow', about: 'Where a group spends, and what can be hedged', w: 6, h: 2, title: 'Spending by {g}', f: { g: 'group' }, d: { g: 'carry' }, draw(el, o) { const L = M.companies.filter(c => c.spend && (o.g === 'carry' ? c.year && bears(c) : o.g === 'all' || c.group === o.g)), r = river(el, L, { h: el.clientHeight }); return r.stop; } },
  price: { name: 'Price of an input', about: 'History, next-year range and a comparison', w: 3, h: 1, title: '{c} price, {y}, with {vs}', f: { c: 'priced', vs: 'vs', y: 'years' }, d: { c: 'copper', vs: '', y: '5' }, draw(el, o) { priceChart(el, o.c, { y: o.y, vs: o.vs, h: el.clientHeight }); } },
  hedge: { name: 'Hedge against no hedge', about: 'What a contract would have done to the price', w: 3, h: 1, title: '{c}, hedged and not', f: { c: 'hedged' }, d: { c: 'copper', p: 60 }, num: { p: [0, 100] }, draw(el, o, save) {
    el.innerHTML = `<div></div><div class="sl"><div class="hd"><span data-t></span></div><input type="range" min="0" max="100" step="5" value="${o.p}" aria-label="Share covered"></div>`; const go = hedgePath(el.firstChild, o.c, { h: el.clientHeight - 58 }), r = $('input', el);
    const say = () => { r.style.setProperty('--p', r.value + '%'); const w = go(r.value / 100); $('[data-t]', el).textContent = `${r.value}% covered: a typical 6-month swing goes from ${pct(w.from)} to ${pct(w.to)}`; }; say(); r.oninput = say; r.onchange = () => { o.p = +r.value; save(); }; } },
  company: { name: 'One company', about: 'Its mix, its bill and a bad year', w: 3, h: 1, title: '{id}', f: { id: 'company' }, d: { id: 'maruti' }, draw(el, o) { const c = CO[o.id]; if (!c.inputs || !c.inputs.length) { el.innerHTML = '<p class="note">No input mix for this company.</p>'; return; } el.innerHTML = `<div class="tco">${ingot(c)}<div class="result">${c.year ? `<div><b class="${c.bill_now >= 0 ? 'up' : 'down'}">${cr(c.bill_now, 1)}</b><span>against ${M.fy}</span></div><div><b>${cr(c.year.p95)}</b><span>a bad year</span></div>` : ''}<div><b>${pct(canHedge(c))}</b><span>can be hedged</span></div></div><p class="note">${esc(companySentence(c))}</p><a href="#/company/${c.id}">Open the full page</a></div>`; } },
  years: { name: 'One hundred years', about: 'How far a company\'s bill could move', w: 3, h: 1, title: '{id}: 100 possible years', f: { id: 'live' }, d: { id: 'maruti' }, draw(el, o) { yearDots(el, { h: el.clientHeight })(sorted(E.losses(CO[o.id]))); } },
  rank: { name: 'Who is hit hardest', about: 'The top companies, ranked', w: 3, h: 1, title: 'Hit hardest {when}, {unit}', f: { when: 'when', unit: 'unit' }, d: { when: 'now', unit: 'cr' }, draw(el, o) { const b = document.createElement('div'); el.appendChild(b); hardest(b, { rows: Math.max(3, Math.floor(el.clientHeight / 38)) })(o.when, o.unit); } },
  drivers: { name: 'What is driving the bill', about: 'Inputs that added or saved money, by month', w: 3, h: 1, title: 'What is driving the bill', f: {}, d: {}, draw(el) { drivers(el, payers(), el.clientHeight - (el.clientWidth < 620 ? 76 : 0)); } },
  dates: { name: 'Dates to watch', about: 'Rule changes with a deadline', w: 2, h: 1, title: 'Dates to watch', f: {}, d: {}, draw(el) { el.innerHTML = `<div class="list">${dateList(6) || '<p class="note">No dates ahead.</p>'}</div>`; } },
  mine: { name: 'Your own exposure', about: 'Type what you buy and see the risk', w: 3, h: 2, title: 'Your own exposure', f: {}, d: { e: 1000, r: [['steel', 1200], ['copper', 400], ['plastics', 300]] }, rows: true, draw(el, o, save) {
    el.innerHTML = '<div class="tco"><div data-b></div><div class="result" data-n></div><div data-d></div><div data-m></div></div>'; const dots = yearDots($('[data-d]', el), { h: 190 }); let w;
    const go = () => { const c = makeCo(o.r, o.e); $('[data-b]', el).innerHTML = c.inputs.length ? ingot(c) : ''; $('[data-n]', el).innerHTML = c.year ? `<div><b class="${c.bill_now >= 0 ? 'up' : 'down'}">${cr(c.bill_now, 1)}</b><span>against ${M.fy}</span></div><div><b>${cr(c.year.p95, 1)}</b><span>a bad year${o.e ? `, ${pct(c.year.p95 / o.e)} of EBITDA` : ''}</span></div><div><b>${pct(canHedge(c))}</b><span>can be hedged</span></div>` : `<p class="note">${esc(c.no_rupee)}</p>`; $('[data-d]', el).hidden = !c.year; if (c.year) dots(sorted(E.losses(c))); };
    go(); mixEdit($('[data-m]', el), o, () => { clearTimeout(w); w = setTimeout(() => { go(); save(); }, 220); }); return () => clearTimeout(w); } },
  note: { name: 'Note', about: 'Your own words beside the numbers', w: 2, h: 1, title: 'Note', f: {}, d: { x: '' }, text: { x: 2000 }, draw(el, o, save) { el.innerHTML = '<textarea class="noteb" maxlength="2000" aria-label="Note" placeholder="Type a note"></textarea>'; const t = $('textarea', el); t.value = o.x; t.oninput = () => { o.x = t.value; save(); }; } }
};
const START = {
  desk: { t: 'Treasury desk', n: 'Treasury desk', l: [['river', {}, 6, 2], ['hedge', { c: 'copper' }], ['price', { c: 'crude' }], ['rank', {}], ['dates', {}, 3, 1]] },
  client: { t: 'One client', n: 'Client view: Maruti Suzuki', l: [['company', { id: 'maruti' }], ['years', { id: 'maruti' }], ['price', { c: 'steel' }], ['price', { c: 'plastics' }], ['hedge', { c: 'alum' }, 4, 1], ['note', { x: 'What to raise at the next meeting:' }]] },
  mine: { t: 'My exposure', n: 'My exposure', l: [['mine', {}], ['price', { c: 'steel' }], ['hedge', { c: 'copper' }]] },
  blank: { t: 'Empty board', n: 'My board', l: [] }
};
function cleanTile(t) {
  const T = t && TILES[t.k]; if (!T || !Object.hasOwn(TILES, t.k)) return null; const i = t.o && typeof t.o === 'object' ? t.o : {}, o = JSON.parse(JSON.stringify(T.d));
  for (const f in T.f) if (CHOICE[T.f[f]]().some(c => c[0] === String(i[f]))) o[f] = String(i[f]);
  for (const f in T.num || {}) if (Number.isFinite(+i[f]) && i[f] !== null && i[f] !== undefined) o[f] = clamp(+i[f], ...T.num[f]);
  for (const f in T.text || {}) if (typeof i[f] === 'string') o[f] = i[f].slice(0, T.text[f]);
  if (T.rows) { if (Array.isArray(i.r)) o.r = i.r.filter(r => Array.isArray(r) && Object.hasOwn(M.hedge, r[0]) && Number.isFinite(+r[1])).slice(0, 14).map(r => [r[0], clamp(+r[1], 0, 1e7)]); if (Number.isFinite(+i.e)) o.e = clamp(+i.e, 0, 1e7); }
  return { k: t.k, w: clamp(Math.round(+t.w) || T.w, 2, 6), h: clamp(Math.round(+t.h) || T.h, 1, 3), o };
}
function clean(b) { return b && b.v === 1 && Array.isArray(b.t) ? { v: 1, n: String(b.n || 'My board').slice(0, 80), t: b.t.slice(0, 24).map(cleanTile).filter(Boolean) } : null; }
const starter = k => ({ v: 1, n: START[k].n, t: START[k].l.map(([q, o, w, h]) => cleanTile({ k: q, o, w, h })) });
const pack64 = b => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(b)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const open64 = s => { try { return clean(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))))); } catch (e) { return null; } };
const loadBoard = () => { try { return clean(JSON.parse(store.get('rr-board'))); } catch (e) { return null; } };
const saveBoard = b => store.set('rr-board', JSON.stringify(b));
function pin(k, o) {
  const b = loadBoard() || starter('blank'), t = cleanTile({ k, o }); if (b.t.length >= 24) { toast('Your board is full. Remove a tile first.'); return; }
  b.t.push(t); saveBoard(b); toast(`${TILES[k].name} pinned to your board.`, 'Open board', () => location.hash = '#/board');
}

function viewBoard(root, code) {
  const guest = code ? open64(code) : null; let B = guest || loadBoard() || starter('desk'); const stops = new Map(); let mine = !guest;
  const save = () => { if (mine) saveBoard(B); };
  root.innerHTML = `<div class="view"><section class="block"><h1 class="sr">${esc(B.n)}</h1>
      ${guest ? `<div class="stop row"><p>This board came from a link. Changes here are not saved until you keep it.${loadBoard() ? ' Keeping it replaces your own board.' : ''}</p><button class="btn" id="keep">Keep this board</button><a class="btn quiet" href="#/board">Open mine</a></div>` : code ? '<div class="stop"><p>That link does not hold a board we can read, so this is your own.</p></div>' : ''}
      <div class="bhead"><input class="h1in" id="bn" maxlength="80" aria-label="Board name" value="${esc(B.n)}"><div class="bar noprint"><div class="menu"><button class="btn" id="add" aria-expanded="false" aria-controls="addm">${icon('plus')}Add a tile</button><div class="drop" id="addm" hidden>${Object.entries(TILES).map(([k, t]) => `<button type="button" data-k="${k}"><b>${t.name}</b><span>${t.about}</span></button>`).join('')}</div></div>
        <div class="menu"><button class="btn quiet" id="st" aria-expanded="false" aria-controls="stm">Start from</button><div class="drop slim" id="stm" hidden>${Object.entries(START).map(([k, t]) => `<button type="button" data-s="${k}"><b>${t.t}</b></button>`).join('')}</div></div>
        ${icoBtn('share', 'link-simple', 'Copy a link to this board')}${icoBtn('bpr', 'printer', 'Print this board')}</div></div>
      <p class="note noprint">${innerWidth < 640 ? 'Drag a tile by its handle to move it. Tap the underlined words to change what it shows.' : 'Drag a tile by its handle, pull its corner to resize, and change the underlined words. With the keyboard, focus the handle or corner and use the arrow keys.'}</p></section>
    <div class="board" id="board"></div><div class="sr" aria-live="assertive" id="bsay"></div></div>`;
  const grid = $('#board', root), cols = () => getComputedStyle(grid).gridTemplateColumns.split(' ').length, tell = t => $('#bsay', root).textContent = t;
  const spanW = w => { const c = cols(); return c === 6 ? w : c === 2 ? (w > 3 ? 2 : 1) : 1; };
  const size = (el, t) => { el.style.gridColumn = `span ${spanW(t.w)}`; el.style.gridRow = `span ${cols() === 1 && t.k !== 'mine' ? Math.min(t.h, t.k === 'river' ? 1 : t.h) : cols() === 1 ? 3 : t.h}`; };
  const fill = (el, t) => { stops.get(t)?.(); const b = $('.tb', el); b.innerHTML = ''; b.className = 'tb'; delete b.dataset.live; b.style.height = ''; const box = document.createElement('div'); box.className = 'tbi'; b.appendChild(box); let s; try { s = TILES[t.k].draw(box, t.o, save); } catch (e) { console.error(e); box.innerHTML = '<p class="note">This tile could not be drawn.</p>'; } stops.set(t, typeof s === 'function' ? s : null); };
  const flip = (move, skip) => { const L = $$('.tilec', grid), was = new Map(L.map(e => [e, [e.offsetLeft, e.offsetTop]])); move(); if (still) return; L.forEach(e => { if (e === skip || !e.isConnected) return; const [x, y] = was.get(e), dx = x - e.offsetLeft, dy = y - e.offsetTop; if (dx || dy) e.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)' }); }); };
  const sync = () => { B.t = $$('.tilec', grid).map(e => e.tile); save(); empty(); };
  const empty = () => { const e = $('.emptyb', grid); if (B.t.length) e?.remove(); else if (!e) grid.innerHTML = '<div class="emptyb"><h2>Nothing here yet</h2><p>Add a tile above, or press the pin on any chart across the site.</p></div>'; };
  const title = t => esc(TILES[t.k].title).replace(/\{(\w+)\}/g, (_, f) => `<select data-f="${f}" aria-label="${{ c: 'Input', vs: 'Compare with', y: 'Years', id: 'Company', when: 'Period', unit: 'Unit', g: 'Companies' }[f]}">${CHOICE[TILES[t.k].f[f]]().map(([v, n]) => `<option value="${esc(v)}" ${v === t.o[f] ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`);
  const make = t => {
    const el = document.createElement('article'); el.className = 'tilec panel'; el.tile = t; el.setAttribute('aria-label', TILES[t.k].name);
    el.innerHTML = `<header><button type="button" class="ico hdl" aria-label="Move ${TILES[t.k].name}. Use arrow keys">${icon('dots-six-vertical')}</button><h3>${title(t)}</h3><button type="button" class="ico rm" aria-label="Remove ${TILES[t.k].name}">${icon('x')}</button></header><div class="tb"></div><button type="button" class="rz" aria-label="Resize ${TILES[t.k].name}. Use arrow keys"></button>`;
    size(el, t); $$('select', el).forEach(s => s.onchange = () => { t.o[s.dataset.f] = s.value; save(); fill(el, t); });
    $('.rm', el).onclick = () => { const at = B.t.indexOf(t); flip(() => el.remove()); stops.get(t)?.(); stops.delete(t); sync(); toast(`${TILES[t.k].name} removed.`, 'Undo', () => { if (!grid.isConnected) { const b = loadBoard(); if (b) { b.t.splice(at, 0, t); saveBoard(b); } return; } $('.emptyb', grid)?.remove(); const n = make(t); flip(() => grid.insertBefore(n, $$('.tilec', grid)[at] || null)); fill(n, t); sync(); }); };
    const hdl = $('.hdl', el), rz = $('.rz', el);
    hdl.onkeydown = e => { const d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]; if (!d) return; e.preventDefault(); const L = $$('.tilec', grid), i = L.indexOf(el), j = i + d; if (j < 0 || j >= L.length) return; flip(() => grid.insertBefore(el, d < 0 ? L[j] : L[j].nextSibling)); hdl.focus(); sync(); tell(`${TILES[t.k].name}, position ${j + 1} of ${L.length}`); };
    hdl.onpointerdown = e => drag(e, el, hdl);
    rz.onkeydown = e => { const [w, h] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key] || []; if (w === undefined) return; e.preventDefault(); resize(el, t, t.w + w, t.h + h); fill(el, t); save(); tell(`${t.w} of 6 columns wide, ${t.h} rows tall`); };
    rz.onpointerdown = e => { e.preventDefault(); rz.setPointerCapture(e.pointerId); const x = e.clientX, y = e.clientY, w = t.w, h = t.h, cw = (grid.clientWidth + GAP) / 6; el.classList.add('sizing'); rz.onpointermove = q => resize(el, t, w + Math.round((q.clientX - x) / cw), h + Math.round((q.clientY - y) / (ROW + GAP))); rz.onpointerup = rz.onpointercancel = () => { rz.onpointermove = rz.onpointerup = rz.onpointercancel = null; el.classList.remove('sizing'); fill(el, t); save(); }; };
    return el;
  };
  const resize = (el, t, w, h) => { w = clamp(w, 2, 6); h = clamp(h, 1, 3); if (w === t.w && h === t.h) return; flip(() => { t.w = w; t.h = h; size(el, t); }, el); };
  let drop = null;
  const drag = (e, el, hdl) => {
    if (e.button) return; e.preventDefault(); hdl.focus(); const g = () => grid.getBoundingClientRect(), dx = e.clientX - g().left - el.offsetLeft, dy = e.clientY - g().top - el.offsetTop; let px = e.clientX, py = e.clientY, on = true, held = null, at = [px, py]; el.classList.add('moving'); grid.classList.add('sorting');
    const place = () => { const b = g(); el.style.transform = `translate(${px - b.left - dx - el.offsetLeft}px,${py - b.top - dy - el.offsetTop}px)`; };
    const step = () => {
      const b = g(), x = px - b.left, y = py - b.top, L = $$('.tilec', grid), over = L.find(o => o !== el && x > o.offsetLeft && x < o.offsetLeft + o.offsetWidth && y > o.offsetTop && y < o.offsetTop + o.offsetHeight);
      if (over && (over !== held || Math.hypot(px - at[0], py - at[1]) > 48)) { at = [px, py]; const a = L.indexOf(el), z = L.indexOf(over); flip(() => grid.insertBefore(el, a < z ? over.nextSibling : over), el); } held = over || null; place();
    };
    const roll = () => { if (!on) return; const v = py < 110 ? -(110 - py) / 7 : py > innerHeight - 90 ? (py - innerHeight + 90) / 7 : 0; if (v) { scrollBy(0, v); step(); } requestAnimationFrame(roll); }; roll();
    // Listen on the document: moving a tile in the page would drop a pointer capture held by its handle.
    const id = e.pointerId, move = q => { if (q.pointerId === id) { px = q.clientX; py = q.clientY; step(); } }, ev = ['pointerup', 'pointercancel'];
    const end = q => { if (q && q.pointerId !== id) return; on = false; drop = null; grid.classList.remove('sorting'); document.removeEventListener('pointermove', move); ev.forEach(k => document.removeEventListener(k, end)); if (!el.isConnected) return; const m = el.style.transform; el.style.transform = ''; el.classList.remove('moving'); if (!still) el.animate([{ transform: m }, { transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)' }); sync(); };
    document.addEventListener('pointermove', move); ev.forEach(k => document.addEventListener(k, end)); drop = end;
  };
  const draw = () => { stops.forEach(s => s && s()); stops.clear(); grid.innerHTML = ''; empty(); B.t.forEach(t => grid.appendChild(make(t))); $$('.tilec', grid).forEach(el => onSee(el, () => fill(el, el.tile))); };
  draw();

  const menus = [['#add', '#addm'], ['#st', '#stm']].map(q => q.map(s => $(s, root))), shut = () => menus.forEach(([b, m]) => { m.hidden = true; b.setAttribute('aria-expanded', false); });
  menus.forEach(([b, m]) => b.onclick = () => { const o = m.hidden; shut(); m.hidden = !o; b.setAttribute('aria-expanded', o); if (o) $('button', m).focus(); });
  const away = e => { if (e.type === 'keydown' ? e.key === 'Escape' : !e.target.closest('.menu')) { const o = menus.find(q => !q[1].hidden); shut(); if (o && e.type === 'keydown') o[0].focus(); } }; document.addEventListener('click', away); document.addEventListener('keydown', away);
  $('#addm', root).onclick = e => { const b = e.target.closest('button'); if (!b) return; shut(); if (B.t.length >= 24) { toast('A board holds 24 tiles. Remove one first.'); return; } const t = cleanTile({ k: b.dataset.k }), el = make(t); $('.emptyb', grid)?.remove(); grid.appendChild(el); fill(el, t); sync(); el.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' }); $('.hdl', el).focus({ preventScroll: true }); };
  $('#stm', root).onclick = e => { const b = e.target.closest('button'); if (!b) return; shut(); const old = B, n = starter(b.dataset.s), set = v => { B = v; $('#bn', root).value = B.n; save(); draw(); }; set(n); toast(`Now showing: ${START[b.dataset.s].t}.`, 'Undo', () => grid.isConnected ? set(old) : saveBoard(old)); };
  $('#bn', root).oninput = e => { B.n = e.target.value.trim() || 'My board'; save(); };
  $('#share', root).onclick = async () => { const own = B.t.some(t => t.k === 'mine' || t.k === 'note'), url = location.href.split('#')[0] + '#/board/' + pack64(B); try { await navigator.clipboard.writeText(url); toast(own ? 'Link copied. It carries your notes and your own figures.' : 'Link copied.'); } catch (e) { prompt('Copy this link', url); } };
  $('#bpr', root).onclick = () => print(); if (guest) $('#keep', root).onclick = () => { mine = true; saveBoard(B); location.hash = '#/board'; toast('Saved as your board.'); };
  return () => { if (drop) drop(); stops.forEach(s => s && s()); document.removeEventListener('click', away); document.removeEventListener('keydown', away); };
}
