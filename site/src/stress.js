// ------------------------------------------------------------------- stress --
const DIALS = [
  ['oil', 'Oil and fuels', ['crude', 'dubai', 'jet', 'diesel', 'bunker', 'petcoke']], ['gas', 'Gas and LNG', ['lng', 'natgas', 'apmgas']], ['coal', 'Coal', ['coal', 'coaldom']], ['steel', 'Steel and iron ore', ['steel', 'ironore', 'ferroalloy']],
  ['metal', 'Copper, aluminium, zinc, lead', ['copper', 'alum', 'zinc', 'lead', 'nickel']], ['prec', 'Gold and silver', ['gold', 'silver', 'pallad']], ['chem', 'Plastics and chemicals', ['plastics', 'pvc', 'sbr', 'carbonblack', 'ethylene', 'caustic', 'sodaash', 'ammonia', 'dap', 'sulphur']],
  ['farm', 'Food and farm', ['palm', 'soyoil', 'sunoil', 'sugar', 'wheat', 'milk', 'coffee', 'cocoa', 'tea', 'copra', 'cotton', 'natrub', 'tobacco']]];
function viewStress(root, ep) {
  let mode = 'real', cur = M.episodes.find(e => e.id === ep) || M.episodes.find(e => e.id === 'gulf26'), who = 'carry', unit = 'cr'; const dial = {}; let fx = 0;
  root.innerHTML = `<div class="view"><section class="block"><header><div><h1>What if it happened again?</h1><p id="why"></p></div>${seg('mode', [['real', 'Replay a real shock'], ['own', 'Build your own']], mode, 'Kind of stress')}</header>
      <div class="panel" id="stage"></div></section>
    <section class="two level" style="grid-template-columns:minmax(0,1fr) minmax(0,1.35fr)"><div class="block"><header><div><h2>What moved</h2></div></header><div class="panel"><div id="mv"></div></div></div>
      <div class="block"><header><div><h2 id="whoT"></h2></div><div class="bar">${seg('who', [['carry', 'Carry the cost'], ['sells', 'Sell it']], who, 'Which companies')}${seg('u', [['cr', '₹ crore'], ['eb', '% of EBITDA']], unit, 'Unit')}</div></header><div class="panel"><div id="hit"></div></div></div></section>
    <p class="note">Impact is the price move applied to a full year of purchases at today's prices, before any hedge or price rise. ${M.companies.filter(c => !c.year).length} companies without enough price data are left out.</p></div>`;
  const mv = ranking($('#mv', root)), hit = ranking($('#hit', root)), tr = c => { const a = worldRupee(c); return a.filter(Boolean); };
  const moves = () => { if (mode === 'real') return cur.moves; const o = {}; for (const [k, , L] of DIALS) for (const c of L) { const k0 = M.markets[c]; if (!k0 || !k0.kind) continue; const dollar = k0.kind === 'world' || M.hedge[c].i; const v = (1 + (dial[k] || 0) / 100) * (1 + (dollar ? fx / 100 : 0)) - 1; if (v) o[c] = v; } return o; };
  const upd = () => {
    const m = moves(), used = new Set(M.companies.flatMap(c => [...(c.inputs || []), ...(c.outputs || [])].map(i => i.c)));
    const top = Object.entries(m).filter(([c]) => used.has(c)).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 14).sort((a, b) => b[1] - a[1]);
    mv(top.map(([c, v]) => ({ id: c, name: nm(c), href: '#/market/' + c, v })), v => pct(v, 1));
    if (!top.length) $('#mv', root).style.height = '40px';
    const L = M.companies.filter(c => c.year && (who === 'carry' ? bears(c) : c.reach === 'sells')).map(c => ({ c, v: sum(c.inputs, i => i.priced ? i.spend * (1 + M.markets[i.c].vs_fy) * (m[i.c] || 0) : 0) - sum(c.outputs, o => o.priced ? o.sales * (1 + M.markets[o.c].vs_fy) * (m[o.c] || 0) : 0) })).filter(x => Math.abs(x.v) > 1 && (unit === 'cr' || !x.c.eb_flag)).map(x => ({ id: x.c.id, name: x.c.name, href: '#/company/' + x.c.id, v: unit === 'eb' ? x.v / x.c.ebitda : x.v, tip: `<b>${esc(x.c.name)}</b>${cr(x.v, 1)}, ${pct(x.v / x.c.ebitda, 1)} of EBITDA` })).sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).slice(0, 14).sort((a, b) => b.v - a.v);
    hit(L, v => unit === 'eb' ? pct(v, 1) : cr(v, 1));
    $('#whoT', root).textContent = who === 'carry' ? 'Who would pay' : 'Who would gain or lose';
    $('#why', root).textContent = mode === 'real' ? `${cur.name}, ${day(cur.from)} to ${day(cur.to)}. ${cur.why} The rupee moved ${pct(cur.fx, 1)} against the dollar. These are the actual moves, all markets together, applied to today's companies.` : 'Set your own moves. The rupee dial lifts every input with a dollar benchmark by the same amount, which assumes full import parity.';
  };
  const stage = () => {
    const S = $('#stage', root);
    if (mode === 'own') {
      S.innerHTML = `<div class="sliders" style="grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:20px 36px">${[...DIALS, ['fx', 'Dollar against the rupee']].map(([k, t]) => `<div class="sl" data-d="${k}"><div class="hd"><span>${t}</span><span class="num" data-o>${pct((k === 'fx' ? fx : dial[k] || 0) / 100, 1, 0)}</span></div><input type="range" min="${k === 'fx' ? -15 : -60}" max="${k === 'fx' ? 25 : 150}" step="${k === 'fx' ? 1 : 5}" value="${k === 'fx' ? fx : dial[k] || 0}" aria-label="${t}, change in percent" style="--fillc:var(--ink)"></div>`).join('')}</div>`;
      $$('.sl', S).forEach(s => { const r = $('input', s), p = () => r.style.setProperty('--p', (r.value - r.min) / (r.max - r.min) * 100 + '%'); p(); r.addEventListener('input', () => { p(); $('[data-o]', s).textContent = pct(r.value / 100, 1, 0); s.dataset.d === 'fx' ? fx = +r.value : dial[s.dataset.d] = +r.value; upd(); }); });
      return;
    }
    S.innerHTML = `<div class="bar" style="margin-bottom:14px">${M.episodes.map(e => `<button type="button" class="btn ${e === cur ? '' : 'quiet'}" data-e="${e.id}">${e.name}</button>`).join('')}</div><div id="tl"></div><p class="note" style="margin-top:8px">ICE Brent, rupees a barrel. Shaded bands are the shocks; select one to replay it.</p>`;
    lineChart($('#tl', S), { series: [{ pts: tr('crude'), color: 'var(--ink)', width: 1.8, name: 'Brent' }], unit: ' rupees', h: 230, bands: M.episodes.map(e => ({ ...e, t0: Date.parse(e.from), t1: Date.parse(e.to), on: e === cur })), onBand: pick });
    S.onclick = e => { const b = e.target.closest('[data-e]'); if (b) pick(b.dataset.e); };
  };
  const pick = id => { cur = M.episodes.find(e => e.id === id); stage(); upd(); };
  stage(); upd();
  onSeg(root, 'mode', v => { mode = v; if (v === 'own' && !Object.keys(dial).length) { dial.oil = 30; fx = 5; } stage(); upd(); });
  onSeg(root, 'who', v => { who = v; upd(); }); onSeg(root, 'u', v => { unit = v; upd(); });
}
