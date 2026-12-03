'use strict';
var test = require('node:test');
var assert = require('node:assert');
var ex = require('../js/export.js');

var D = new Date(2026, 11, 2);

test('fileName: standard', function () {
  assert.strictEqual(ex.fileName({ id: 'okon-kpi' }, '16:9', 'png', D), 'ssb-okon-kpi-16x9-2026-12-02.png');
  assert.strictEqual(ex.fileName({ id: 'valg-storting-parti' }, '1:1', 'svg', D), 'ssb-valg-storting-parti-1x1-2026-12-02.svg');
});

test('fileName: bare ASCII, små bokstaver, uten mellomrom', function () {
  var n = ex.fileName({ id: 'Økonomi Æ/Å ø' }, '16:9', '.PNG', D);
  assert.ok(/^[a-z0-9._-]+$/.test(n), n);
  assert.strictEqual(n, 'ssb-okonomi-ae-a-o-16x9-2026-12-02.png');
});

test('fileName: tomme og rare verdier', function () {
  assert.strictEqual(ex.fileName(null, 'x', 'png', D), 'ssb-diagram-16x9-2026-12-02.png');
  assert.strictEqual(ex.fileName({ id: '  ' }, '1:1', 'png', D), 'ssb-diagram-1x1-2026-12-02.png');
  assert.strictEqual(ex.fileName({ id: '--a--' }, '1:1', 'png', new Date(2026, 0, 5)), 'ssb-a-1x1-2026-01-05.png');
});

test('dataUrlToBlob', function () {
  var b = ex.dataUrlToBlob('data:image/png;base64,AAECAw==');
  assert.strictEqual(b.type, 'image/png');
  assert.strictEqual(b.size, 4);
});

test('finishSvg: legger på mål, viewBox og hvit bakgrunn', function () {
  var s = ex.finishSvg('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><text>Kilde</text></svg>', 1920, 1080);
  assert.ok(/<svg[^>]*width="1920"/.test(s));
  assert.ok(/<svg[^>]*height="1080"/.test(s));
  assert.ok(/<svg[^>]*viewBox="0 0 1920 1080"/.test(s));
  assert.ok(/<rect[^>]*fill="#ffffff"/.test(s));
  assert.ok(s.indexOf('<text>Kilde</text>') > 0);
  assert.strictEqual((s.match(/width="/g) || []).length, 2); // svg + rect
});

test('finishSvg: bevarer eksisterende viewBox uten duplikat', function () {
  var s = ex.finishSvg('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1" viewBox="0 0 1920 1080"></svg>', 1920, 1080);
  assert.strictEqual((s.match(/viewBox=/g) || []).length, 1);
});
