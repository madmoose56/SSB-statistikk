'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var ssb = require('../js/ssb.js');
var templates = require('../js/templates.js');
var charts = require('../js/charts.js');

function load(id) {
  var json = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', id + '.json'), 'utf8'));
  var t = templates.getTemplate(id);
  var parsed = ssb.parseJsonStat(json);
  // samme fixed-logikk som App.fixedFor i index.html: strengverdier uten '*' / uttrykk, utenom x- og serie-dimensjon
  var fixed = {};
  Object.keys(t.selections).forEach(function (k) {
    var v = t.selections[k];
    if (k !== t.xDim && k !== t.seriesDim && typeof v === 'string' && v !== '*' && !/[()]/.test(v)) { fixed[k] = v; }
  });
  var data = ssb.toSeries(parsed, { xDim: t.xDim, seriesDim: t.seriesDim, fixed: fixed });
  return { t: t, parsed: parsed, data: data };
}
function sum(arr) { return arr.reduce(function (a, v) { return a + (v === null ? 0 : v); }, 0); }
function idx(data, name) { return data.categories.indexOf(name); }

// Fixturene er hentet med URL-en malen selv bygger (verifiseres her mot malens utvalg).
test('fixturenes dimensjoner stemmer med malenes utvalg', function () {
  ['valg-storting-parti', 'valg-kommune-parti', 'valg-deltakelse'].forEach(function (id) {
    var t = templates.getTemplate(id);
    var json = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', id + '.json'), 'utf8'));
    assert.deepStrictEqual(json.id.slice().sort(), Object.keys(t.selections).sort(), id);
    assert.ok(ssb.buildDataUrl(t.tableId, t.selections).indexOf('/tables/' + t.tableId + '/') > 0);
  });
});

test('valg-storting-parti: to valgår, andeler per parti summerer til ~100 (±1,5)', function () {
  var r = load('valg-storting-parti');
  assert.deepStrictEqual(r.data.series.map(function (s) { return s.name; }), ['2021', '2025']);
  // Summen omfatter alle lister i tabellen inkl. «Andre lister» (08092 gir allerede prosent av godkjente stemmer)
  r.data.series.forEach(function (s) {
    var total = sum(s.data);
    assert.ok(Math.abs(total - 100) <= 1.5, s.name + ' summerer til ' + total);
  });
});

test('valg-storting-parti: parti som mangler et valgår gir null, ikke 0', function () {
  var d = load('valg-storting-parti').data;
  var fred = idx(d, 'Fred og Rettferdighet (FOR)');   // stilte kun i 2025
  assert.ok(fred >= 0);
  assert.strictEqual(d.series[0].data[fred], null);
  assert.strictEqual(d.series[1].data[fred], 0.3);
  var pir = idx(d, 'Piratpartiet');                   // stilte kun i 2021
  assert.strictEqual(d.series[0].data[pir], 0.1);
  assert.strictEqual(d.series[1].data[pir], null);
});

test('valg-storting-parti: de ni store partiene har egne farger, resten får fargene fra reservepaletten', function () {
  var names = load('valg-storting-parti').data.categories;
  var main = ['Arbeiderpartiet', 'Høyre', 'Fremskrittspartiet', 'Sosialistisk Venstreparti', 'Senterpartiet',
    'Venstre', 'Kristelig Folkeparti', 'Miljøpartiet de Grønne', 'Rødt'];
  var explicit = {};
  Object.keys(charts.PARTY_COLORS).forEach(function (k) { explicit[charts.PARTY_COLORS[k]] = true; });
  var nonExplicit = [];
  names.forEach(function (n) {
    if (!explicit[charts.partyColor(n)]) { nonExplicit.push(n); }
  });
  main.concat(['Andre lister']).forEach(function (n) {
    assert.ok(names.indexOf(n) >= 0, n + ' finnes i fixturen');
    assert.ok(nonExplicit.indexOf(n) < 0, n + ' mangler partifarge');
  });
  assert.strictEqual(nonExplicit.length, names.length - 10);
  // reservefarger skal aldri kollidere med en eksplisitt partifarge
  nonExplicit.forEach(function (n) { assert.ok(!explicit[charts.partyColor(n)]); });
});

test('valg-kommune-parti: malen henter antall stemmer (RoysterP er alltid 100 for «Stemmer i alt») og regner andel', function () {
  var r = load('valg-kommune-parti');
  assert.strictEqual(r.t.selections.ContentsCode, 'Royster');
  assert.strictEqual(r.t.share, true);
  assert.deepStrictEqual(r.data.series.map(function (s) { return s.name; }), ['2019', '2023']);
  var sh = ssb.toShare(r.data);
  sh.series.forEach(function (s) {
    var total = sum(s.data);
    assert.ok(Math.abs(total - 100) <= 0.5, s.name + ' summerer til ' + total);
  });
  var h = idx(sh, 'Høyre');
  assert.ok(sh.series[1].data[h] > 30 && sh.series[1].data[h] < 36, 'Høyre Oslo 2023 ~32 %');
});

test('valg-kommune-parti: parti uten stemmer i et valgår gir null, ikke 0', function () {
  var sh = ssb.toShare(load('valg-kommune-parti').data);
  // Alle navn i Oslo-fixturen har tall begge år; fjern ett år for å teste: ingen 0-verdier skal oppstå
  sh.series.forEach(function (s) {
    s.data.forEach(function (v) { assert.ok(v === null || v > 0); });
  });
  var withNull = ssb.toShare({ categories: ['A', 'B'], series: [{ name: '2019', data: [10, null] }, { name: '2023', data: [5, 5] }] });
  assert.deepStrictEqual(withNull.series[0].data, [100, null]);
  assert.deepStrictEqual(withNull.series[1].data, [50, 50]);
});

test('toShare: null og 0-sum håndteres uten NaN', function () {
  var r = ssb.toShare({ categories: ['A', 'B'], series: [{ name: 'x', data: [null, null] }] });
  assert.deepStrictEqual(r.series[0].data, [null, null]);
});

test('orderByLast: synkende etter siste serie, null sist, tomme kategorier droppes, top N', function () {
  var data = {
    categories: ['A', 'B', 'C', 'D', 'E'],
    series: [{ name: '2021', data: [1, 2, null, null, 9] }, { name: '2025', data: [5, null, 7, null, 3] }]
  };
  var o = ssb.orderByLast(data, {});
  assert.deepStrictEqual(o.categories, ['C', 'A', 'E', 'B']);       // D droppet (tom); B (null i siste) sist
  assert.deepStrictEqual(o.series[0].data, [null, 1, 9, 2]);
  assert.deepStrictEqual(o.series[1].data, [7, 5, 3, null]);
  assert.deepStrictEqual(ssb.orderByLast(data, { top: 2 }).categories, ['C', 'A']);
  assert.deepStrictEqual(ssb.orderByLast(data, { keep: function (i) { return i !== 2; } }).categories, ['A', 'E', 'B']);
  // stabil rekkefølge ved lik verdi
  var tie = ssb.orderByLast({ categories: ['X', 'Y'], series: [{ name: 's', data: [4, 4] }] }, {});
  assert.deepStrictEqual(tie.categories, ['X', 'Y']);
});

test('valg-storting-parti: rangering gir de store partiene først i fast rekkefølge (siste valg synkende)', function () {
  var r = load('valg-storting-parti');
  var o = ssb.orderByLast(r.data, { top: 12 });
  assert.strictEqual(o.categories.length, 12);
  assert.deepStrictEqual(o.categories.slice(0, 3), ['Arbeiderpartiet', 'Fremskrittspartiet', 'Høyre']);
  var last = o.series[1].data;
  for (var i = 1; i < last.length; i++) { assert.ok(last[i - 1] >= last[i]); }
});

test('valg-deltakelse: valgtype-serier over tid, null for år uten valg av typen', function () {
  var r = load('valg-deltakelse');
  assert.deepStrictEqual(r.data.series.map(function (s) { return s.name; }), ['Kommunestyre- og fylkestingsvalg', 'Stortingsvalg']);
  assert.strictEqual(r.t.chartType, 'line');
  var i2021 = r.data.categories.indexOf('2021'), i2023 = r.data.categories.indexOf('2023');
  assert.strictEqual(r.data.series[0].data[i2021], null);
  assert.strictEqual(r.data.series[1].data[i2021], 77.2);
  assert.strictEqual(r.data.series[0].data[i2023], 62.4);
  assert.strictEqual(r.data.series[1].data[i2023], null);
  assert.ok(r.t.connectGaps, 'linjene må forbindes over år uten valg av typen');
  assert.ok(r.t.dropEmpty);
});

test('valg-deltakelse: 1904 har status ".." (tall mangler) og beholdes som null; år uten valg (".") droppes', function () {
  var r = load('valg-deltakelse');
  var d = ssb.toSeries(r.parsed, { xDim: r.t.xDim, seriesDim: r.t.seriesDim, fixed: {}, status: true });
  var i1904 = d.categories.indexOf('1904');
  assert.strictEqual(d.series[0].status[i1904], '..');
  assert.strictEqual(d.series[1].status[i1904], '.');
  var cleaned = ssb.orderByLast(d, { sort: false });
  var c1904 = cleaned.categories.indexOf('1904');
  assert.ok(c1904 >= 0, '1904 (tall mangler) skal beholdes som synlig hull');
  assert.strictEqual(cleaned.series[0].data[c1904], null);
  assert.strictEqual(cleaned.series[0].status[c1904], '..');
  // 1926, 1972 og 1994: status "." i begge serier = ikke valg, droppes
  ['1926', '1972', '1994'].forEach(function (y) {
    assert.ok(d.categories.indexOf(y) >= 0);
    assert.ok(cleaned.categories.indexOf(y) < 0, y + ' skal droppes');
  });
  assert.strictEqual(cleaned.categories[0], '1829');
  assert.strictEqual(cleaned.categories[cleaned.categories.length - 1], '2025');
  // uten status-info (gammel oppførsel) droppes alle tomme år
  assert.ok(ssb.orderByLast(r.data, { sort: false }).categories.indexOf('1904') < 0);
});

test('connectGaps bygger bro over null men ikke over år der tallet mangler (status "..")', function () {
  var data = { categories: ['a', 'b', 'c', 'd', 'e'], series: [{ name: 'S', data: [1, null, 3, null, 5], status: [null, '.', null, '..', null] }] };
  var opt = charts.buildOption(data, { chartType: 'line', connectGaps: true });
  assert.strictEqual(opt.series.length, 2);
  assert.ok(opt.series.every(function (s) { return s.name === 'S' && s.connectNulls === true; }));
  assert.deepStrictEqual(opt.series[0].data, [1, null, 3, null, null]);   // bro a-c over b
  assert.deepStrictEqual(opt.series[1].data, [null, null, null, null, 5]);
  // uten '..' forblir det én serie
  var plain = charts.buildOption({ categories: ['a', 'b'], series: [{ name: 'S', data: [1, 2], status: [null, '.'] }] }, { chartType: 'line', connectGaps: true });
  assert.strictEqual(plain.series.length, 1);
  // tooltip viser én rad per navn, helst med tall
  var html = opt.tooltip.formatter([{ seriesName: 'S', value: null, axisValueLabel: 'd', marker: '' }, { seriesName: 'S', value: null, axisValueLabel: 'd', marker: '' }]);
  assert.strictEqual(html.split('<br/>').length, 2);
});

test('footnote: dropEmpty-maler får aksenotatet etter kildelinjen', function () {
  assert.strictEqual(charts.NO_SCALE_NOTE, 'Kun valgår vises; aksen har ikke jevn tidsskala.');
  var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(html.indexOf('t.dropEmpty ? ') > 0 && html.indexOf('S.charts.NO_SCALE_NOTE') > 0);
  var opt = charts.buildOption({ categories: ['a'], series: [{ name: 'S', data: [1] }] },
    { chartType: 'line', source: 'Kilde: SSB, tabell 13151 · hentet 03.12.2026' + String.fromCharCode(10) + charts.NO_SCALE_NOTE });
  var txt = opt.graphic[0].style.text;
  assert.strictEqual(txt.indexOf('Kilde: SSB, tabell 13151'), 0);
  assert.ok(/Kun valgår vises; aksen har ikke jevn tidsskala[.]$/.test(txt));
});

test('buildOption: connectGaps forbinder linje over null, standard gjør det ikke', function () {
  var data = { categories: ['1', '2', '3'], series: [{ name: 'a', data: [1, null, 3] }] };
  assert.strictEqual(charts.buildOption(data, { chartType: 'line' }).series[0].connectNulls, false);
  var opt = charts.buildOption(data, { chartType: 'line', connectGaps: true });
  assert.strictEqual(opt.series[0].connectNulls, true);
  assert.strictEqual(opt.series[0].data[1], null);
});
