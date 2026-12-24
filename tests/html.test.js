const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('workspace script parses',()=>{new vm.Script(fs.readFileSync('app/workspace.js','utf8'))});
test('atlas navigation and dependency tree script parses',()=>{new vm.Script(fs.readFileSync('app/radar-atlas.js','utf8'))});
test('market refresh and scenario script parses',()=>{new vm.Script(fs.readFileSync('app/radar-markets.js','utf8'))});
test('directory has unique company IDs',()=>{const cs=JSON.parse(fs.readFileSync('data/company-directory.json','utf8'));assert.ok(cs.length>0);assert.equal(new Set(cs.map(c=>c.id)).size,cs.length);cs.forEach(c=>assert.ok(c.name&&c.sector))});
