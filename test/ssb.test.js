'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');
var ssb = require('../js/ssb.js');

function loadFixture() {
  return JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'kpi-jsonstat2.json'), 'utf8'));
}

test('buildDataUrl bygger v2-URL med valueCodes', function () {
  var url = ssb.buildDataUrl('14710', { Tid: ['2026M09', '2026M10'] });
  assert.ok(url.indexOf('https://data.ssb.no/api/pxwebapi/v2/tables/14710/data?') === 0);
  assert.ok(url.indexOf('valueCodes[Tid]=2026M09,2026M10') !== -1);
  assert.ok(url.indexOf('lang=no') !== -1);
  assert.ok(url.indexOf('outputFormat=json-stat2') !== -1);
  assert.ok(url.indexOf('/api/v0/') === -1);
});

test('buildDataUrl URL-koder verdier men ikke [ ]-nøkler, og godtar streng', function () {
  var url = ssb.buildDataUrl('07459', { Region: 'K 0301', Tid: 'top(5)' });
  assert.ok(url.indexOf('valueCodes[Region]=K%200301') !== -1);
  assert.ok(url.indexOf('valueCodes[Tid]=top(5)') !== -1);
});

test('buildMetadataUrl', function () {
  assert.strictEqual(ssb.buildMetadataUrl('14710'),
    'https://data.ssb.no/api/pxwebapi/v2/tables/14710/metadata?lang=no');
});

test('parseJsonStat leser fixturen', function () {
  var p = ssb.parseJsonStat(loadFixture());
  assert.strictEqual(p.tableId, '14710');
  assert.strictEqual(p.updated, '2026-11-10T07:00:00Z');
  assert.ok(p.label.indexOf('Konsumprisindeks') !== -1);
  assert.strictEqual(p.dimensions.length, 2);
  var tid = p.dimensions[1];
  assert.strictEqual(tid.id, 'Tid');
  assert.deepStrictEqual(tid.codes, ['2026M05', '2026M06', '2026M07', '2026M08', '2026M09', '2026M10']);
  assert.deepStrictEqual(p.values, [103, 102.8, 103.8, 103.5, 104, 104.3]);
});

test('toSeries gir riktig antall kategorier og serier', function () {
  var s = ssb.toSeries(ssb.parseJsonStat(loadFixture()),
    { xDim: 'Tid', seriesDim: 'ContentsCode', fixed: {} });
  assert.strictEqual(s.categories.length, 6);
  assert.strictEqual(s.series.length, 1);
  assert.strictEqual(s.series[0].name, 'Konsumprisindeks');
  assert.deepStrictEqual(s.series[0].data, [103, 102.8, 103.8, 103.5, 104, 104.3]);
});

// NB: Fixturen er ekte SSB-data. Manglende verdier er her konstruert ved å
// redigere kopier i minnet: celle 1 settes til null, celle 2 til ".." (PxWeb-
// symbol for manglende), og celle 3 merkes via status-objektet (JSON-stat).
test('manglende verdier blir null, ikke 0 (redigert kopi av fixturen)', function () {
  var json = loadFixture();
  json.value[1] = null;
  json.value[2] = '..';
  json.status = { '3': 'not available' };
  var s = ssb.toSeries(ssb.parseJsonStat(json),
    { xDim: 'Tid', seriesDim: 'ContentsCode', fixed: {} });
  assert.deepStrictEqual(s.series[0].data, [103, null, null, null, 104, 104.3]);
});

test('toSeries med fast dimensjon og flere serier (syntetisk 2x2x2)', function () {
  var json = {
    label: 'x', updated: 'u', extension: { px: { tableid: 'T' } },
    id: ['Region', 'Kjonn', 'Tid'], size: [2, 2, 2],
    dimension: {
      Region: { label: 'r', category: { index: { A: 0, B: 1 }, label: { A: 'Alfa', B: 'Beta' } } },
      Kjonn: { label: 'k', category: { index: { 1: 0, 2: 1 }, label: { 1: 'Menn', 2: 'Kvinner' } } },
      Tid: { label: 't', category: { index: { 2025: 0, 2026: 1 }, label: { 2025: '2025', 2026: '2026' } } }
    },
    value: [1, 2, 3, 4, 5, 6, 7, 8]
  };
  var s = ssb.toSeries(ssb.parseJsonStat(json),
    { xDim: 'Tid', seriesDim: 'Region', fixed: { Kjonn: '2' } });
  assert.deepStrictEqual(s.categories, ['2025', '2026']);
  assert.deepStrictEqual(s.series, [
    { name: 'Alfa', data: [3, 4] },
    { name: 'Beta', data: [7, 8] }
  ]);
});

test('tidSelection beholder eksplisitte perioder (mer enn to) og begrenser til delområde', function () {
  var all = ['2009', '2013', '2017', '2021', '2025'];
  var tpl = ['2013', '2017', '2021', '2025'];
  assert.deepStrictEqual(ssb.tidSelection(tpl, all, '2013', '2025'), ['2013', '2017', '2021', '2025']);
  assert.deepStrictEqual(ssb.tidSelection(tpl, all, '2017', '2021'), ['2017', '2021']);
  assert.deepStrictEqual(ssb.tidSelection(tpl, all, '2025', '2013'), ['2013', '2017', '2021', '2025']);
});

test('tidSelection: to perioder, stjerne og top()', function () {
  var all = ['2009', '2013', '2017', '2021', '2025'];
  assert.deepStrictEqual(ssb.tidSelection(['2021', '2025'], all, '2013', '2025'), ['2013', '2025']);
  assert.deepStrictEqual(ssb.tidSelection(['2021', '2025'], all, '2021', '2021'), ['2021']);
  assert.strictEqual(ssb.tidSelection('*', all, '2009', '2025'), '*');
  assert.deepStrictEqual(ssb.tidSelection('*', all, '2013', '2021'), ['2013', '2017', '2021']);
  assert.deepStrictEqual(ssb.tidSelection('top(1)', all, '2017', '2017'), ['2017']);
});
