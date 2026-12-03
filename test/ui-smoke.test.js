'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');

var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

function scriptSrcs() {
  var out = [];
  var re = /<script[^>]+src="([^"]+)"/g;
  var m;
  while ((m = re.exec(html))) { out.push(m[1]); }
  return out;
}

test('alle lokale script-filer finnes og modulene er referert', function () {
  var srcs = scriptSrcs();
  var local = srcs.filter(function (s) { return /^js\//.test(s); });
  local.forEach(function (s) {
    assert.ok(fs.existsSync(path.join(root, s)), 'mangler ' + s);
  });
  ['format', 'ssb', 'cache', 'templates', 'charts', 'regions', 'export'].forEach(function (name) {
    assert.ok(local.indexOf('js/' + name + '.js') >= 0, 'js/' + name + '.js er ikke referert');
  });
});

test('ECharts-script er med', function () {
  assert.ok(scriptSrcs().indexOf('lib/echarts.min.js') >= 0);
  assert.ok(fs.existsSync(path.join(root, 'lib/echarts.min.js')));
});

test('Versjon 2 vises', function () {
  assert.ok(html.indexOf('Versjon 2') >= 0);
});

test('manifest er gyldig', function () {
  var m = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
  assert.ok(m.name);
  assert.strictEqual(m.start_url, './');
  assert.strictEqual(m.display, 'standalone');
  assert.strictEqual(m.icons.length, 2);
  m.icons.forEach(function (ic) {
    assert.ok(fs.existsSync(path.join(root, ic.src)), 'mangler ikon ' + ic.src);
  });
});
