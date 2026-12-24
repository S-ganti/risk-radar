// The page and the nightly job must agree. Run: node --test tests/engine.test.js
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm');
const Engine = require('../site/src/engine.js');
const model = JSON.parse(fs.readFileSync('data/model.json', 'utf8'));

test('browser engine reproduces every published company range', () => {
  const e = Engine.create(model);
  let n = 0;
  for (const co of model.companies) {
    if (!co.year) continue;
    const s = Array.from(e.losses(co)).sort((a, b) => a - b), size = Math.max(50, Math.abs(co.year.p95));
    assert.ok(Math.abs(Engine.quantile(s, .95) - co.year.p95) / size < .01, `${co.id} p95 ${Engine.quantile(s, .95)} vs ${co.year.p95}`);
    assert.ok(Math.abs(Engine.quantile(s, .05) - co.year.p5) / size < .01, `${co.id} p5`);
    n++;
  }
  assert.ok(n >= 50, `only ${n} companies have a rupee range`);
});

test('a full hedge on an index-linked input removes that input', () => {
  const e = Engine.create(model), co = model.companies.find(c => c.id === 'polycab');
  const only = { inputs: co.inputs.filter(x => x.c === 'copper'), outputs: [] };
  const left = e.losses(only, { cover: { copper: 1 }, indexed: { copper: true } });
  assert.ok(Math.max(...left.map(Math.abs)) < 1e-6);
});

test('more pass-through means less risk', () => {
  const e = Engine.create(model), co = model.companies.find(c => c.id === 'maruti');
  const p95 = o => Engine.quantile(Array.from(e.losses(co, o)).sort((a, b) => a - b), .95);
  assert.ok(p95({ pass: .5 }) < p95({ pass: 0 }));
});

test('the bad year is measured against the bill at today\'s prices', () => {
  const co = model.companies.find(c => c.id === 'interglobe'), jet = co.inputs.find(x => x.c === 'jet'), k = model.markets.jet;
  const want = jet.spend * (1 + k.vs_fy) * k.year.p95;
  assert.ok(Math.abs(co.year.p95 / want - 1) < .02, `${co.year.p95} vs ${want}`);
});

// Calm markets are stretched past their record on purpose. This guards the jumpy ones, where
// counting one shock twice once gave jet fuel a bad year of +245%.
test('no jumpy market is given a bad year far beyond anything on record', () => {
  for (const [c, r] of Object.entries(model.sim.ret)) {
    if (!(model.markets[c].year?.p95 > .4)) continue;
    const lv = [0]; r.forEach(v => lv.push(lv.at(-1) + v));
    let worst = 0;
    for (let i = 0; i + 12 < lv.length; i++) worst = Math.max(worst, lv.slice(i + 1, i + 13).reduce((t, v) => t + Math.exp(v - lv[i]), 0) / 12 - 1);
    assert.ok(model.markets[c].year.p95 < worst * 1.8, `${c}: ${model.markets[c].year.p95} against a record of ${worst}`);
  }
});

test('built page parses, is self-contained and matches its source', () => {
  const html = fs.readFileSync('index.html', 'utf8').replace(/\r/g, '');
  assert.doesNotMatch(html, /<script[^>]+src=/);
  for (const f of ['icons', 'core', 'stream', 'overview', 'companies', 'markets', 'stress', 'hedge', 'board', 'method', 'boot']) assert.ok(html.includes(fs.readFileSync(`site/src/${f}.js`, 'utf8').replace(/\r/g, '')), `${f}.js changed; run python scripts/build_site.py`);
  for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) new vm.Script(m[1]);
});
