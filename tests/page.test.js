// Checks the sums the page does for itself, against the figures the nightly job published.
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), vm = require('node:vm');
const model = JSON.parse(fs.readFileSync('data/model.json', 'utf8'));
const saved = {};
const box = {
  console, TextEncoder, TextDecoder, btoa, atob, setTimeout, clearTimeout, performance, innerWidth: 1440, matchMedia: () => ({ matches: false }), addEventListener() {},
  localStorage: { getItem: k => saved[k] ?? null, setItem: (k, v) => { saved[k] = String(v); }, removeItem: k => { delete saved[k]; } }, location: { hash: '' }
};
// A stand-in element: enough for a chart to draw itself and leave its markup behind.
const frames = []; let strokes = [];
const pen = () => ({ setTransform() {}, clearRect() {}, fillRect() {}, beginPath() {}, fill() {}, stroke() {}, createLinearGradient: () => ({ addColorStop() {} }), measureText: t => ({ width: t.length * 7 }), moveTo(x, y) { this.p = [x, y]; }, lineTo(x, y) { if (this.p) strokes.push([...this.p, x, y]); this.p = null; } });
const kids = [], fake = (w = 300) => { const o = { clientWidth: w, clientHeight: 300, style: { setProperty() {} }, dataset: {}, value: '0', isConnected: true, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, addEventListener() {}, setAttribute() {}, removeAttribute() {}, getAttribute: () => null, append() {}, prepend() {}, appendChild(k) { return k; }, remove() {}, closest: () => null, getContext: pen, getTotalLength: () => 100, getBoundingClientRect: () => ({ left: 0, top: 0, width: w, height: 300 }), querySelectorAll: () => [], querySelector: () => fake(w) }; o.firstChild = null; Object.defineProperty(o, 'firstChild', { get: () => fake(w) }); Object.defineProperty(o, 'innerHTML', { get: () => o.html || '', set: v => { o.html = v; kids.push(v); } }); return o; };
Object.assign(box, { requestAnimationFrame: f => frames.push(f), cancelAnimationFrame() {}, removeEventListener() {}, devicePixelRatio: 1, getComputedStyle: () => ({ getPropertyValue: () => '#336699' }) });
box.window = box; box.document = { createElement: () => fake(), createElementNS: () => fake(), documentElement: {}, addEventListener() {}, querySelector: () => fake(), querySelectorAll: () => [] };
vm.createContext(box);
const src = ['engine', 'icons', 'core', 'stream', 'overview', 'companies', 'markets', 'stress', 'hedge', 'board', 'method'].map(f => fs.readFileSync(`site/src/${f}.js`, 'utf8')).join('\n');
vm.runInContext(src + `\n;globalThis.boot = m => { M = m; E = Engine.create(M); M.companies.forEach(c => CO[c.id] = c); };
globalThis.page = { steps, payers, flowData, shares, pct, windowMoves, onWeek, monthlyPaid, makeCo, clean, open64, pack64, starter, START, TILES, squarify, pack, pin, loadBoard, priceChart, yearDots, hedgePath, stream };`, box);
box.boot(model); const P = box.page, plain = x => JSON.parse(JSON.stringify(x));

test('the time slider ends on the published price change and bill', () => {
  const T = P.steps(), last = T.n - 1; let n = 0;
  for (const [c, k] of Object.entries(model.markets)) if (k.kind && T.f[c]) { assert.ok(Math.abs(T.at(c, last) - 1 - k.vs_fy) < .005, `${c}: ${T.at(c, last) - 1} vs ${k.vs_fy}`); n++; }
  assert.ok(n > 40, `only ${n} inputs`);
  const list = P.payers(), mine = list.reduce((t, c) => t + c.inputs.reduce((u, i) => u + (i.priced ? i.spend * (T.at(i.c, last) - 1) : 0), 0), 0), theirs = list.reduce((t, c) => t + c.bill_now, 0);
  assert.ok(Math.abs(mine / theirs - 1) < .005, `${mine} vs ${theirs}`);
});

test('the flow graphic accounts for every rupee', () => {
  const list = P.payers(), D = P.flowData(list), want = list.reduce((t, c) => t + c.inputs.reduce((u, i) => u + i.spend, 0), 0);
  for (const got of [D.total, D.mid.reduce((t, m) => t + m.v, 0), Object.values(D.grp).reduce((t, v) => t + v, 0)]) assert.ok(Math.abs(got / want - 1) < 1e-9);
  for (const v of [[30.4, 27.9, 22.3, 3.4, 16], [1, 1, 1], [5], [.2, 99.8], [0, 0]]) { const r = P.shares(v), t = v.reduce((a, b) => a + b, 0); assert.equal(r.reduce((a, b) => a + b, 0), t ? 100 : 0); r.forEach((x, i) => assert.ok(!t || Math.abs(x - v[i] / t * 100) < 1)); }
  assert.deepEqual([P.pct(-.001, 1, 0), P.pct(0, 1), P.pct(-.02, 1), P.pct(.5, 1)], ['0%', '0%', '−2.0%', '+50%']);
});

// The nightly job has daily prices and the page has weekly ones. So a monthly price has to match,
// and a world price has to fall between the weekly readings on either side of each date.
test('replaying any dates agrees with the published replays', () => {
  const week = 6048e5, iso = t => new Date(t).toISOString().slice(0, 10);
  for (const e of model.episodes) {
    const a = P.onWeek(e.from), b = P.onWeek(e.to), near = d => [-1, 0, 1].map(k => P.onWeek(iso(Date.parse(d) + k * week))), got = P.windowMoves(e.from, e.to), off = [], spike = []; let n = 0;
    const all = near(a).flatMap(x => near(b).filter(y => y > x).map(y => P.windowMoves(x, y).moves));
    for (const [c, v] of Object.entries(e.moves)) {
      const k = model.markets[c]; if (!k.kind || got.moves[c] === undefined) continue; n++;
      if (k.kind === 'india' || k.world.asof.length === 7) { if (Math.abs(got.moves[c] - v) > (k.kind === 'india' ? .004 : .01)) off.push(`${c} ${got.moves[c].toFixed(3)} vs ${v}`); continue; }
      const w = all.map(m => m[c]).filter(Number.isFinite), lo = Math.min(...w) - .06, hi = Math.max(...w) + .06; if (v < lo || v > hi) spike.push(`${c} ${v} outside ${lo.toFixed(2)} to ${hi.toFixed(2)}`);
    }
    assert.ok(n > 30, `${e.id}: only ${n} inputs`); assert.deepEqual(off, [], e.id); if (Date.parse(e.to) - Date.parse(e.from) > 8 * week) assert.ok(spike.length <= 1, `${e.id}: ${spike}`);   // short windows end on daily peaks that weekly prices miss
  }
  const d = P.onWeek('2020-03-21'); assert.equal(P.onWeek(d), d); assert.equal(P.onWeek('1990-01-01') > '2017-01-01', true); assert.equal(P.onWeek('2099-01-01'), model.hist.end);
});

test('typing in our own estimates gives back the published company', () => {
  for (const id of ['maruti', 'interglobe', 'polycab']) {
    const c = model.companies.find(x => x.id === id), o = P.makeCo(c.inputs.map(i => [i.c, i.spend]), c.ebitda, {});
    assert.ok(Math.abs(o.year.p95 / c.year.p95 - 1) < .01, `${id} ${o.year.p95} vs ${c.year.p95}`); assert.ok(Math.abs(o.bill_now / c.bill_now - 1) < .01, id);
  }
  assert.equal(P.makeCo([], 0).year, null);
});

test('every hedge chart starts from a real price series, not a trend-free one', () => {
  for (const [c, h] of Object.entries(model.hedge)) if (h.how === 'measured') { const s = P.monthlyPaid(c); assert.ok(s.length >= 119 && Array.from({ length: 110 }, (_, i) => s[9 + i]).every(v => v > 0), c); }
  const s = P.monthlyPaid('copper'); assert.ok(s.at(-1) / s[9] > 1.8, 'Indian copper has roughly doubled since 2017');
});

test('every board tile and every price chart draws at phone and desktop width', () => {
  for (const w of [300, 620, 1200]) {
    kids.length = 0; let n = 0;
    for (const [k, t] of Object.entries(P.TILES)) { try { const stop = t.draw(fake(w), { ...t.d }, () => {}); n++; if (typeof stop === 'function') stop(); } catch (e) { assert.fail(`${k} at ${w}px: ${e.message}`); } }
    for (const [c, k] of Object.entries(model.markets)) if (k.kind) for (const y of ['2', '5', '0']) { try { P.priceChart(fake(w), c, { y }); n++; } catch (e) { assert.fail(`${c} at ${w}px: ${e.message}`); } }
    assert.ok(n > 120, `only ${n} drawn`);
    const bad = kids.find(h => /NaN|undefined|Infinity/.test(h)); assert.ok(!bad, `${w}px: ${String(bad).match(/.{60}(NaN|undefined|Infinity).{30}/s)}`);
  }
});

test('moving lines stay on their path while the timeline moves', () => {
  const a = { a: [0, 0, 100], b: [500, 200, 100], st: 'works', lost: 0 }, W = 500; frames.length = 0;
  const f = P.stream(fake(W), W, 300, false); f.set([a]); let run = frames.pop(), t = 0;
  for (let i = 0; i < 40; i++) {
    a.b[1] = 200 - i * 4; f.set([a]); strokes = []; run(t += 16.7); run = frames.pop(); assert.ok(strokes.length > 100);
    for (const [x0, y0, x1, y1] of strokes) { const s = x1 / 500, e = s * s * s * (s * (s * 6 - 15) + 10), top = a.b[1] * e; assert.ok(y1 >= top - 1e-6 && y1 <= top + 100 + 1e-6, 'left its ribbon'); assert.ok(Math.hypot(x1 - x0, y1 - y0) < 20, 'a stray streak'); }
  }
  f.stop();
});

test('a board survives a trip through its link', () => {
  for (const k of Object.keys(P.START)) { const b = P.starter(k); assert.equal(b.t.length, P.START[k].l.length, `${k} lost a tile`); assert.deepEqual(plain(P.open64(P.pack64(b))), plain(b)); }
});

test('a link cannot bring in anything the page does not know', () => {
  assert.equal(P.open64('not a board'), null); assert.equal(P.clean(null), null); assert.equal(P.clean({ v: 2, t: [] }), null); assert.equal(P.clean({ v: 1, t: 'x' }), null);
  const b = plain(P.clean({ v: 1, n: 'x'.repeat(500), t: [{ k: 'constructor' }, { k: '__proto__' }, null, 7, { k: 'price', w: 99, h: -4, o: { c: '<img src=x>', y: 'zz' } },
    { k: 'mine', o: { r: [['copper', 1e99], ['<b>', 5], 'x', ['steel', 'abc']], e: -5 } }, { k: 'hedge', o: { p: 900 } }, { k: 'note', o: { x: 'n'.repeat(9999) } }] }));
  assert.equal(b.n.length, 80); assert.deepEqual(b.t.map(t => t.k), ['price', 'mine', 'hedge', 'note']);
  assert.deepEqual(b.t[0], { k: 'price', w: 6, h: 1, o: { c: 'copper', vs: '', y: '5' } }); assert.deepEqual(b.t[1].o, { e: 0, r: [['copper', 1e7]] }); assert.equal(b.t[2].o.p, 100); assert.equal(b.t[3].o.x.length, 2000);
  assert.equal(plain(P.clean({ v: 1, t: Array(99).fill({ k: 'dates' }) })).t.length, 24);
});

test('pinning adds a tile to the saved board', () => {
  delete saved['rr-board']; P.pin('company', { id: 'polycab' }); P.pin('hedge', { c: 'alum', p: 40 });
  assert.deepEqual(plain(P.loadBoard()).t.map(t => [t.k, t.o]), [['company', { id: 'polycab' }], ['hedge', { c: 'alum', p: 40 }]]);
});

test('map boxes fill their space without overlapping', () => {
  const v = [500, 220, 90, 60, 60, 30, 8, 2, 1].map((x, i) => ({ id: i, v: x })), out = P.squarify(v, 0, 0, 800, 500);
  assert.ok(Math.abs(out.reduce((t, r) => t + r.w * r.h, 0) - 4e5) < 1);
  for (const a of out) { assert.ok(a.x > -.01 && a.y > -.01 && a.x + a.w < 800.01 && a.y + a.h < 500.01); for (const b of out) if (a.id < b.id) assert.ok(a.x + a.w <= b.x + .01 || b.x + b.w <= a.x + .01 || a.y + a.h <= b.y + .01 || b.y + b.h <= a.y + .01, `${a.id} and ${b.id}`); }
  const c = P.pack([40, 30, 22, 9, 9, 5, 5, 4].map(r => ({ r }))); for (let i = 0; i < c.length; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(c[i].x - c[j].x, c[i].y - c[j].y) >= c[i].r + c[j].r);
});
