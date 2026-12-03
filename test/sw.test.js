'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');

var root = path.join(__dirname, '..');
var sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

function precache() {
  var m = /var PRECACHE = \[([\s\S]*?)\];/.exec(sw);
  assert.ok(m, 'fant ikke PRECACHE i sw.js');
  var out = [];
  var re = /"([^"]+)"/g, x;
  while ((x = re.exec(m[1]))) { out.push(x[1]); }
  return out;
}

test('alle filer i precache finnes på disk', function () {
  precache().forEach(function (f) {
    assert.ok(fs.existsSync(path.join(root, f)), 'mangler ' + f);
  });
});

test('alt index.html trenger offline er i precache', function () {
  var list = precache();
  var need = ['index.html', 'personvern.html', 'support.html', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png'];
  var re = /<script[^>]+src="([^"]+)"/g, x;
  while ((x = re.exec(html))) {
    assert.ok(!/^https?:/.test(x[1]), 'ekstern script: ' + x[1]);
    need.push(x[1]);
  }
  ['manifest', 'apple-touch-icon'].forEach(function (rel) {
    var m = new RegExp('<link rel="' + rel + '" href="([^"]+)"').exec(html);
    assert.ok(m, 'fant ikke link ' + rel);
    need.push(m[1]);
  });
  need.forEach(function (f) { assert.ok(list.indexOf(f) >= 0, f + ' mangler i precache'); });
});

test('CACHE-versjon stemmer med Versjon N i index.html', function () {
  var c = /var CACHE = "ssbstat-v(\d+)"/.exec(sw);
  var v = /Versjon (\d+)/.exec(html);
  assert.ok(c && v);
  assert.strictEqual(c[1], v[1]);
});

test('sw.js blander seg ikke inn i data.ssb.no / andre opphav', function () {
  assert.ok(/url\.origin !== self\.location\.origin/.test(sw));
  assert.ok(!/fetch\(\s*["']https?:/.test(sw));
});

test('index.html registrerer sw.js kun på http(s) med relativ sti', function () {
  assert.ok(/serviceWorker\.register\('sw\.js'\)/.test(html));
  assert.ok(/location\.protocol/.test(html));
});
