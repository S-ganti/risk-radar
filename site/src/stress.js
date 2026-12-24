// ------------------------------------------------------------------- stress --
const DIALS = [
  ['oil', 'Oil and fuels', ['crude', 'dubai', 'jet', 'diesel', 'bunker', 'petcoke']], ['gas', 'Gas and LNG', ['lng', 'natgas', 'apmgas']], ['coal', 'Coal', ['coal', 'coaldom']], ['steel', 'Steel and iron ore', ['steel', 'ironore', 'ferroalloy']],
  ['metal', 'Copper, aluminium, zinc, lead', ['copper', 'alum', 'zinc', 'lead', 'nickel']], ['prec', 'Gold and silver', ['gold', 'silver', 'pallad']], ['chem', 'Plastics and chemicals', ['plastics', 'pvc', 'sbr', 'carbonblack', 'ethylene', 'caustic', 'sodaash', 'ammonia', 'dap', 'sulphur']],
  ['farm', 'Food and farm', ['palm', 'soyoil', 'sunoil', 'sugar', 'wheat', 'milk', 'coffee', 'cocoa', 'tea', 'copra', 'cotton', 'natrub', 'tobacco']]];
// What every price did between two dates. Same method as the nightly job, on the weekly
// prices the page holds: world prices at each date in rupees, and for monthly prices (the Indian
// index, coal, nickel, tin) the month the window opens to the month after it closes. tests/page.test.js checks the two agree.
// Dates are first moved to the nearest weekly price, so the figures are true for the dates on screen.
const byMonth = k => k.kind === 'india' || k.world.asof.length === 7;
const onWeek = d => { const n = M.hist.n, i = clamp(Math.round((Date.parse(d) - +weekDate(0)) / 6048e5), 0, n - 1); return weekDate(i).toISOString().slice(0, 10); };
function windowMoves(d0, d1) {
  const M0 = mIdx(M.hist.im0), a = Date.parse(d0), b = Date.parse(d1), o = {}, last = (s, t) => { let r = null; for (const p of s) { if (!p) continue; if (p.t > t) break; r = p.v; } return r; };
  for (const c in M.markets) {
    const k = M.markets[c]; if (!k.kind) continue; let p0, p1;
    if (byMonth(k)) { const s = monthlyPaid(c), end = k.kind === 'india' ? s.length - 1 : mIdx(k.world.asof) - M0; p0 = s[mIdx(d0) - M0]; p1 = s[Math.min(mIdx(d1) + 1 - M0, end)]; } else { const s = worldRupee(c); p0 = last(s, a); p1 = last(s, b); }
    if (p0 && p1) o[c] = p1 / p0 - 1;
  }
  const usd = M.hist.usd.map((v, i) => ({ t: +weekDate(i), v })); return { moves: o, fx: last(usd, b) / last(usd, a) - 1 };
}
function viewStress(root, ep) {
  let mode = 'real', cur = M.episodes.find(e => e.id === ep) || M.episodes.find(e => e.id === 'gulf26'), who = 'carry', unit = 'cr', shown = 0; const dial = {}; let fx = 0;
  root.innerHTML = `<div class="view"><section class="block"><header><div><h1>What if it happened again?</h1><p id="why"></p></div></header>
      <div class="bar">${seg('mode', [['real', 'Replay the past'], ['own', 'Build your own']], mode, 'Kind of stress')}<span id="eps" class="bar"></span></div>
      <div id="stage"></div></section>
    <section class="block"><header><div><h2 id="whoT"></h2><p id="tot"></p></div><div class="bar">${seg('who', [['carry', 'Carry the cost'], ['sells', 'Sell it']], who, 'Which companies')}${seg('u', [['cr', '₹ crore'], ['eb', '% of EBITDA']], unit, 'Unit')}</div></header>
      <div class="duo even"><div id="hit"></div><div class="block"><h3>What moved</h3><div id="mv"></div></div></div></section>
    <p class="note">Impact is the price move applied to a full year of purchases at today's prices, before any hedge or price rise. ${M.companies.filter(c => !c.year).length} companies without enough price data are left out.</p></div>`;
  const mv = ranking($('#mv', root)), hit = ranking($('#hit', root)), tr = c => { const a = worldRupee(c); return a.filter(Boolean); };
  const moves = () => { if (mode === 'real') return cur.moves; const o = {}; for (const [k, , L] of DIALS) for (const c of L) { const k0 = M.markets[c]; if (!k0 || !k0.kind) continue; const dollar = k0.kind === 'world' || M.hedge[c].i; const v = (1 + (dial[k] || 0) / 100) * (1 + (dollar ? fx / 100 : 0)) - 1; if (v) o[c] = v; } return o; };
  const upd = () => {
    const m = moves(), used = new Set(M.companies.flatMap(c => [...(c.inputs || []), ...(c.outputs || [])].map(i => i.c)));
    const top = Object.entries(m).filter(([c]) => used.has(c)).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 14).sort((a, b) => b[1] - a[1]);
    mv(top.map(([c, v]) => ({ id: c, name: nm(c), href: '#/market/' + c, v })), v => pct(v, 1));
    if (!top.length) $('#mv', root).style.height = '40px';
    const all = M.companies.filter(c => c.year && (who === 'carry' ? bears(c) : c.reach === 'sells')).map(c => ({ c, v: sum(c.inputs, i => i.priced ? i.spend * (1 + M.markets[i.c].vs_fy) * (m[i.c] || 0) : 0) - sum(c.outputs, o => o.priced ? o.sales * (1 + M.markets[o.c].vs_fy) * (m[o.c] || 0) : 0) }));
    const L = all.filter(x => Math.abs(x.v) > 1 && (unit === 'cr' || !x.c.eb_flag)).map(x => ({ id: x.c.id, name: x.c.name, href: '#/company/' + x.c.id, v: unit === 'eb' ? x.v / x.c.ebitda : x.v, tip: `<b>${esc(x.c.name)}</b>${cr(x.v, 1)}, ${pct(x.v / x.c.ebitda, 1)} of EBITDA` })).sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).slice(0, 14).sort((a, b) => b.v - a.v);
    hit(L, v => unit === 'eb' ? pct(v, 1) : cr(v, 1));
    $('#whoT', root).textContent = who === 'carry' ? 'Who would pay' : 'Who would gain or lose';
    const total = sum(all, x => x.v), was = shown, T = $('#tot', root); shown = total;
    tween(450, k => { const v = was + (total - was) * k; T.innerHTML = `Together, <b class="${(who === 'carry') === (v >= 0) ? 'up' : 'down'}">${cr(Math.abs(v))}</b> ${who === 'carry' ? (v >= 0 ? 'more' : 'less') + ' a year' : (v >= 0 ? 'worse' : 'better') + ' off a year'} across ${all.length} companies.`; });
    $('h1', root).textContent = mode === 'real' ? 'What if it happened again?' : 'What if prices moved like this?'; $('#why', root).textContent = mode === 'real' ? `${cur.name}, ${day(cur.from)} to ${day(cur.to)}. ${cur.why ? cur.why + ' ' : ''}The dollar ${cur.fx >= 0 ? 'rose' : 'fell'} ${pct(Math.abs(cur.fx), 0)} against the rupee. These are the actual moves, all markets together, applied to today's companies.` : 'Set your own moves. The rupee dial lifts every input with a dollar benchmark by the same amount, which assumes full import parity.';
  };
  const stage = () => {
    const S = $('#stage', root);
    if (mode === 'own') {
      $('#eps', root).innerHTML = '';
      S.innerHTML = `<div class="panel sliders" style="grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:20px 36px">${[...DIALS, ['fx', 'Dollar against the rupee']].map(([k, t]) => `<div class="sl" data-d="${k}"><div class="hd"><span>${t}</span><span class="num" data-o>${pct((k === 'fx' ? fx : dial[k] || 0) / 100, 1, 0)}</span></div><input type="range" min="${k === 'fx' ? -15 : -60}" max="${k === 'fx' ? 25 : 150}" step="${k === 'fx' ? 1 : 5}" value="${k === 'fx' ? fx : dial[k] || 0}" aria-label="${t}, change in percent" style="--fillc:var(--ink)"></div>`).join('')}</div>`;
      $$('.sl', S).forEach(s => { const r = $('input', s), p = () => r.style.setProperty('--p', (r.value - r.min) / (r.max - r.min) * 100 + '%'); p(); r.addEventListener('input', () => { p(); $('[data-o]', s).textContent = pct(r.value / 100, 1, 0); s.dataset.d === 'fx' ? fx = +r.value : dial[s.dataset.d] = +r.value; upd(); }); });
      return;
    }
    $('#eps', root).innerHTML = M.episodes.map(e => `<button type="button" class="btn ${e === cur ? '' : 'quiet'}" data-e="${e.id}" aria-pressed="${e === cur}">${e.name}</button>`).join('');
    const min = weekDate(0).toISOString().slice(0, 10), max = M.hist.end;
    S.innerHTML = `<div id="tl"></div><form class="bar dates2"><label>From<input type="date" id="d0" min="${min}" max="${max}" value="${cur.from}"></label><label>To<input type="date" id="d1" min="${min}" max="${max}" value="${cur.to}"></label><span class="note">ICE Brent, rupees a barrel. Drag across the chart, or set two dates, to replay any other period. Dates move to the nearest weekly price.</span></form>`;
    lineChart($('#tl', S), { series: [{ pts: tr('crude'), color: 'var(--ink)', width: 1.8, name: 'Brent' }], unit: ' rupees', h: 270, bands: [...M.episodes.filter(e => e !== cur), cur].map(e => ({ ...e, t0: Date.parse(e.from), t1: Date.parse(e.to), on: e === cur })), onBand: pick, onBrush: custom });
    $$('input', S).forEach(i => i.onchange = () => { const a = $('#d0', S).value, b = $('#d1', S).value; if (a && b && a < b && a >= min && b <= max) custom(a, b); else toast('Pick a start date before the end date, between ' + day(min) + ' and ' + day(max) + '.'); });
  };
  $('#eps', root).onclick = e => { const b = e.target.closest('[data-e]'); if (b) pick(b.dataset.e); };
  const custom = (from, to) => { from = onWeek(from); to = onWeek(to); if ((Date.parse(to) - Date.parse(from)) / 864e5 < 14) { toast('Pick a period of at least two weeks.'); return; } cur = { id: 'own', name: 'Your period', from, to, ...windowMoves(from, to) }; stage(); upd(); };
  const pick = id => { const e = M.episodes.find(q => q.id === id); if (!e) return; cur = e; stage(); upd(); };
  stage(); upd();
  onSeg(root, 'mode', v => { mode = v; if (v === 'own' && !Object.keys(dial).length) { dial.oil = 30; fx = 5; } stage(); upd(); });
  onSeg(root, 'who', v => { who = v; upd(); }); onSeg(root, 'u', v => { unit = v; upd(); });
}
