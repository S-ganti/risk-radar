// --------------------------------------------------------------------- boot --
const NAV = [['', 'Overview'], ['companies', 'Companies'], ['markets', 'Inputs'], ['stress', 'Stress'], ['hedge', 'Hedge desk'], ['board', 'My board'], ['method', 'Method']];
const VIEWS = { '': viewOverview, companies: viewCompanies, company: viewCompany, markets: viewMarkets, market: viewMarket, stress: viewStress, hedge: viewHedge, board: viewBoard, method: viewMethod };
let leave = null, seen = null;
function route(first) {
  const [, v = '', arg] = location.hash.split('/'), view = VIEWS[v] || viewOverview, tab = { company: 'companies', market: 'markets' }[v] || (VIEWS[v] ? v : '');
  const go = () => {
    leave && leave(); leave = null; hideTip();
    $('#nav').innerHTML = NAV.map(([k, t]) => `<a href="#/${k}" ${k === tab ? 'aria-current="page"' : ''}>${t}</a>`).join('');
    $('#nav').classList.remove('open'); $('#burger').setAttribute('aria-expanded', false);
    const m = $('#main'); m.innerHTML = '<div id="view"></div>'; leave = view($('#view'), arg && decodeURIComponent(arg)) || null;
    if (!first) { scrollTo(0, 0); m.focus({ preventScroll: true }); }
    const h = $('h1', m); document.title = (h ? h.textContent.trim().slice(0, 70) + ' | ' : '') + 'Risk Radar';
  };
  if (!document.startViewTransition || first || still || document.hidden) return go();
  const t = document.startViewTransition(go); t.ready.catch(() => {}); t.finished.catch(() => {}); t.updateCallbackDone.catch(() => {});   // a quick second click cancels the first
}
function search() {
  const box = $('#find'), out = $('#found'), all = [...M.companies.map(c => [c.name, 'company', '#/company/' + c.id]), ...Object.keys(M.sheet).filter(c => M.companies.some(o => (o.inputs || []).some(i => i.c === c))).map(c => [nm(c), 'input', '#/market/' + c])]; let sel = 0, hits = []; if (innerWidth < 960) box.placeholder = 'Find';
  const draw = () => { out.innerHTML = hits.map((h, i) => `<a role="option" href="${h[2]}" class="${i === sel ? 'sel' : ''}">${esc(h[0])}<span>${h[1]}</span></a>`).join(''); out.classList.toggle('open', hits.length > 0); };
  box.addEventListener('input', () => { const q = box.value.trim().toLowerCase(); sel = 0; hits = q ? all.filter(a => a[0].toLowerCase().includes(q)).sort((a, b) => b[0].toLowerCase().startsWith(q) - a[0].toLowerCase().startsWith(q)).slice(0, 9) : []; draw(); });
  box.addEventListener('keydown', e => { if (e.key === 'ArrowDown') { sel = Math.min(hits.length - 1, sel + 1); draw(); e.preventDefault(); } else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); draw(); e.preventDefault(); } else if (e.key === 'Enter' && hits[sel]) { location.hash = hits[sel][2]; box.value = ''; hits = []; draw(); box.blur(); } else if (e.key === 'Escape') { hits = []; draw(); box.blur(); } });
  out.addEventListener('click', () => { box.value = ''; hits = []; draw(); }); document.addEventListener('click', e => { if (!e.target.closest('.find')) { hits = []; draw(); } });
  document.addEventListener('keydown', e => { if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); box.focus(); } });
}
function theme() {
  const r = document.documentElement, b = $('#theme'), sys = matchMedia('(prefers-color-scheme:dark)'), dark = () => r.dataset.theme ? r.dataset.theme === 'dark' : sys.matches, name = () => { b.innerHTML = icon(dark() ? 'sun' : 'moon'); b.dataset.tip = b.ariaLabel = dark() ? 'Switch to light' : 'Switch to dark'; };
  if (store.get('rr-theme')) r.dataset.theme = store.get('rr-theme');
  let was = null; addEventListener('beforeprint', () => { if (dark()) { was = r.dataset.theme || ''; r.dataset.theme = 'light'; } }); addEventListener('afterprint', () => { if (was !== null) { if (was) r.dataset.theme = was; else delete r.dataset.theme; was = null; } });
  name(); b.onclick = () => { r.dataset.theme = dark() ? 'light' : 'dark'; store.set('rr-theme', r.dataset.theme); name(); route(true); };
}
theme();
$('#burger').onclick = () => { const o = $('#nav').classList.toggle('open'); $('#burger').setAttribute('aria-expanded', o); };
fetch('./data/model.json', { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(m => {
  M = m; E = Engine.create(M); M.companies.forEach(c => CO[c.id] = c);
  const age = (Date.now() - Date.parse(M.fetched)) / 864e5, ix = Object.values(M.markets).filter(k => k.kind === 'india').map(k => k.asof).sort().at(-1);
  $('#foot').innerHTML = `<p>World prices to ${day(M.fx.asof)}, Indian price index to ${day(ix)}, accounts for ${M.fy}. Dollar at ₹${num(M.fx.usd, 2)}.${age > 4 ? ` <b class="up">This is ${Math.floor(age)} days old; the nightly update has stopped.</b>` : ''}</p><p>Public data only. Analysis, not advice to trade. Input shares are estimates: check them against your own ledger. <a href="#/method">How far to trust each number</a></p>`;
  search(); route(true); addEventListener('hashchange', () => route());
  let w = innerWidth, t; addEventListener('resize', () => { if (innerWidth === w) return; w = innerWidth; clearTimeout(t); t = setTimeout(() => route(true), 180); });
}).catch(e => { $('#main').innerHTML = `<div class="stop"><h3>The model did not load</h3><p>data/model.json could not be read (${esc(e.message)}). If you opened this file directly, run a local server: python -m http.server</p></div>`; console.error(e); });
