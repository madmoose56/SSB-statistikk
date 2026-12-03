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

// ---- kontekstlinje (region · periode · variant) ----
var tpl = require('../js/templates.js');

test('contextLine: region når malen har regionvalg', function () {
  var t = tpl.getTemplate('valg-kommune-parti');
  // Tid er serie (to valgår): ingen enkeltperiode, bare region
  assert.strictEqual(format.contextLine(t, { regionLabel: 'Oslo', tidCodes: ['2019', '2023'] }), 'Oslo');
  assert.strictEqual(format.contextLine(t, { tidCodes: ['2019', '2023'] }), '');
});

test('contextLine: enkeltperiode formateres, og region kommer først', function () {
  var t = tpl.getTemplate('arbeid-sysselsatte-naring');
  assert.strictEqual(format.contextLine(t, { regionLabel: 'Hele landet', tidCodes: ['2025'] }), 'Hele landet · 2025');
  var k = tpl.getTemplate('innv-landbakgrunn-top10');
  assert.strictEqual(format.contextLine(k, { tidCodes: ['2025'] }), '2025');
  // region som x-akse (innv-andel-kommune) tas ikke med
  var a = tpl.getTemplate('innv-andel-kommune');
  assert.strictEqual(format.contextLine(a, { regionLabel: 'Hele landet', tidCodes: ['2025'] }), '2025');
});

test('contextLine: variant (og måned) når malen har varianter', function () {
  var t = tpl.getTemplate('arbeid-ledighet');
  assert.strictEqual(format.contextLine(t, { tidCodes: ['2026M01', '2026M02'], variantLabel: 'Sesongjustert' }), 'Sesongjustert');
  assert.strictEqual(format.contextLine(t, { variantLabel: 'Ujustert' }), 'Ujustert');
});

test('contextLine: tom når malen ikke har noe å oppgi', function () {
  var t = tpl.getTemplate('okon-bnp');
  assert.strictEqual(format.contextLine(t, { tidCodes: ['2024'], regionLabel: 'X' }), '');
  assert.strictEqual(format.contextLine(tpl.getTemplate('valg-deltakelse'), {}), '');
});

test('contextLine: månedskode som enkeltperiode får norsk navn', function () {
  var t = { selections: { Region: '0' }, xDim: 'NACE', seriesDim: 'ContentsCode' };
  assert.strictEqual(format.contextLine(t, { regionLabel: 'Oslo', tidCodes: ['2026M10'] }), 'Oslo · okt. 2026');
});
