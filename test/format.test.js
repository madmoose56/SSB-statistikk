'use strict';
var test = require('node:test');
var assert = require('node:assert');
var format = require('../js/format.js');

test('formatNumber bruker komma og hardt mellomrom', function () {
  assert.strictEqual(format.formatNumber(1234.5, 1), '1\u00a0234,5');
  assert.strictEqual(format.formatNumber(0.05, 2), '0,05');
  assert.strictEqual(format.formatNumber(-1234567, 0), '-1\u00a0234\u00a0567');
});

test('formatNumber gir tankestrek for null', function () {
  assert.strictEqual(format.formatNumber(null, 1), '\u2013');
});

test('formatDate gir dd.mm.åååå', function () {
  assert.strictEqual(format.formatDate(new Date(2026, 11, 2)), '02.12.2026');
});

test('formatPeriod: måned, kvartal, år og ukjente koder', function () {
  var f = format.formatPeriod;
  assert.strictEqual(f('2026M01'), 'jan. 2026');
  assert.strictEqual(f('2016M11'), 'nov. 2016');
  assert.strictEqual(f('2026M10'), 'okt. 2026');
  assert.strictEqual(f('2020M03'), 'mars 2020');
  assert.strictEqual(f('2020M05'), 'mai 2020');
  assert.strictEqual(f('2020M06'), 'juni 2020');
  assert.strictEqual(f('2020M07'), 'juli 2020');
  assert.strictEqual(f('2020M12'), 'des. 2020');
  assert.strictEqual(f('2026K1'), '1. kv. 2026');
  assert.strictEqual(f('2025K4'), '4. kv. 2025');
  ['2021', '1904', 'M10', '2026M13', '2026M00', '2026K5', 'Hele landet', ''].forEach(function (c) { assert.strictEqual(f(c), c); });
  assert.strictEqual(f(null), '');
});

test('formatTimeAxis: kun kategoriene endres, serier og tall urørt', function () {
  var data = { categories: ['2026M09', '2026M10'], series: [{ name: 'x', data: [1, null] }] };
  var out = format.formatTimeAxis(data);
  assert.deepStrictEqual(out.categories, ['sep. 2026', 'okt. 2026']);
  assert.deepStrictEqual(out.series, data.series);
  assert.deepStrictEqual(data.categories, ['2026M09', '2026M10']);
});
