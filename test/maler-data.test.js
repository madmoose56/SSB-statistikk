'use strict';
// Fixturene er hentet fra SSB 2026-12-03 med URL-en malen selv bygger (Tid-uttrykk er byttet mot
// top(N) slik appen begrenser '*'). Her går de gjennom samme løype som appen: fixedFor -> toSeries -> shapeData.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var ssb = require('../js/ssb.js');
var templates = require('../js/templates.js');
var format = require('../js/format.js');

function readJson(file) {
  return JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', file + '.json'), 'utf8'));
}

// Samme sammenslåing som App.selections: malens utvalg + valgt variants utvalg.
function selectionsFor(t, variantId) {
  var sel = {};
  Object.keys(t.selections).forEach(function (k) { sel[k] = t.selections[k]; });
  (t.variants || []).forEach(function (v) {
    if (v.id === variantId) { Object.keys(v.selections).forEach(function (k) { sel[k] = v.selections[k]; }); }
  });
  return sel;
}

function run(file, id, variantId) {
  var t = templates.getTemplate(id);
  var sel = selectionsFor(t, variantId);
  var parsed = ssb.parseJsonStat(readJson(file));
  var data = ssb.toSeries(parsed, { xDim: t.xDim, seriesDim: t.seriesDim, fixed: ssb.fixedFor(t, sel), status: !!t.dropEmpty });
  return { t: t, sel: sel, parsed: parsed, raw: data, shaped: ssb.shapeData(t, parsed, data) };
}
function nums(arr) { return arr.filter(function (v) { return v !== null; }); }
function min(arr) { return Math.min.apply(null, nums(arr)); }
function max(arr) { return Math.max.apply(null, nums(arr)); }
function dimCodes(file, dim) {
  var json = readJson(file);
  var idx = json.dimension[dim].category.index;
  return Array.isArray(idx) ? idx : Object.keys(idx);
}

// ---- fixture <-> mal ----
test('fixturenes dimensjoner og koder stemmer med malenes (og variantenes) utvalg', function () {
  var cases = [
    ['arbeid-ledighet-sesongjustert', 'arbeid-ledighet', 'sesongjustert'],
    ['arbeid-ledighet-ujustert', 'arbeid-ledighet', 'ujustert'],
    ['arbeid-sysselsatte-naring', 'arbeid-sysselsatte-naring'],
    ['innv-over-tid', 'innv-over-tid'],
    ['innv-landbakgrunn-top10', 'innv-landbakgrunn-top10'],
    ['innv-andel-kommune', 'innv-andel-kommune'],
    ['okon-kpi', 'okon-kpi', 'kpi'],
    ['okon-kpi-jae', 'okon-kpi', 'kpi-jae'],
    ['okon-bnp', 'okon-bnp'],
    ['okon-lonn', 'okon-lonn', 'prosent'],
    ['okon-lonn-kroner', 'okon-lonn', 'kroner']
  ];
  cases.forEach(function (c) {
    var t = templates.getTemplate(c[1]);
    var sel = selectionsFor(t, c[2]);
    var json = readJson(c[0]);
    assert.deepStrictEqual(json.id.slice().sort(), Object.keys(sel).sort(), c[0]);
    Object.keys(sel).forEach(function (dim) {
      if (dim === 'Tid') { return; }
      var v = sel[dim];
      if (typeof v === 'string' && /[*()]/.test(v)) { return; }
      var want = Array.isArray(v) ? v : [v];
      if (want.length === 1 && want[0] === 'B-C') { want = ['B-C']; }
      assert.deepStrictEqual(dimCodes(c[0], dim).slice().sort(), want.slice().sort(), c[0] + ' ' + dim);
    });
    assert.ok(ssb.buildDataUrl(t.tableId, sel).indexOf('/tables/' + t.tableId + '/') > 0);
  });
});

// ---- arbeid-ledighet ----
test('arbeid-ledighet (sesongjustert): én serie, 120 måneder, prosent mellom 1 og 15', function () {
  var r = run('arbeid-ledighet-sesongjustert', 'arbeid-ledighet', 'sesongjustert');
  assert.strictEqual(r.shaped.series.length, 1);
  assert.strictEqual(r.shaped.series[0].name, 'Arbeidsledige i prosent av arbeidsstyrken');
  assert.strictEqual(r.shaped.categories.length, 120);
  assert.strictEqual(r.shaped.categories[119], '2026M10');
  assert.strictEqual(r.shaped.categories[0], '2016M11');       // tidsakse beholder rekkefølgen
  assert.ok(min(r.shaped.series[0].data) > 1 && max(r.shaped.series[0].data) < 15);
  assert.strictEqual(r.t.chartType, 'line');
  assert.strictEqual(r.t.decimals, 1);
});

test('arbeid-ledighet: ujustert variant gir egne tall (ikke samme serie som sesongjustert)', function () {
  var s = run('arbeid-ledighet-sesongjustert', 'arbeid-ledighet', 'sesongjustert');
  var u = run('arbeid-ledighet-ujustert', 'arbeid-ledighet', 'ujustert');
  assert.deepStrictEqual(u.sel.Justering, 'IS');
  assert.strictEqual(u.shaped.categories.length, 120);
  assert.ok(min(u.shaped.series[0].data) > 1 && max(u.shaped.series[0].data) < 15);
  var diff = 0;
  u.shaped.series[0].data.forEach(function (v, i) { if (v !== s.shaped.series[0].data[i]) { diff++; } });
  assert.ok(diff > 10, 'variantene må skille seg (sesongvariasjon), forskjellige punkter: ' + diff);
  assert.strictEqual(readJson('arbeid-ledighet-ujustert').dimension.Justering.category.label.IS, 'Ikke sesongjustert');
});

// ---- arbeid-sysselsatte-naring ----
test('arbeid-sysselsatte-naring: 16 næringsgrupper sortert synkende etter siste verdi', function () {
  var r = run('arbeid-sysselsatte-naring', 'arbeid-sysselsatte-naring');
  assert.strictEqual(r.shaped.categories.length, 16);
  assert.strictEqual(r.shaped.series.length, 1);
  var d = r.shaped.series[0].data;
  for (var i = 1; i < d.length; i++) { assert.ok(d[i - 1] >= d[i], 'synkende ved ' + i); }
  assert.strictEqual(r.shaped.categories[0], 'Helse- og sosialtjenester');
  assert.strictEqual(d[0], 597565);
  assert.strictEqual(r.shaped.categories[15], 'Elektrisitet, vann og renovasjon');
  assert.strictEqual(r.t.chartType, 'hbar');
  // lange etiketter holdes under 40 tegn (leses i liggende søyler)
  r.shaped.categories.forEach(function (c) { assert.ok(c.length <= 40, c); });
  // sum av hovedgruppene er plausibelt for Norge (2,5-3,2 mill. sysselsatte)
  var total = nums(d).reduce(function (a, v) { return a + v; }, 0);
  assert.ok(total > 2500000 && total < 3200000, 'sum ' + total);
});

test('arbeid-sysselsatte-naring: tall som mangler gir null og havner sist (ikke 0)', function () {
  var data = { categories: ['A', 'B', 'C'], series: [{ name: 's', data: [5, null, 9] }] };
  var t = { id: 'x', xDim: 'NACE2007' };
  var out = ssb.shapeData(t, { dimensions: [{ id: 'NACE2007', codes: ['a', 'b', 'c'] }] }, data);
  // kategori uten tall i alle serier droppes av orderByLast
  assert.deepStrictEqual(out.categories, ['C', 'A']);
  assert.deepStrictEqual(out.series[0].data, [9, 5]);
});

// ---- innv-over-tid ----
test('innv-over-tid: to serier (innvandrere, norskfødte), 17 år fra 2010, tall stiger', function () {
  var r = run('innv-over-tid', 'innv-over-tid');
  assert.deepStrictEqual(r.shaped.series.map(function (s) { return s.name; }),
    ['Innvandrere', 'Norskfødte med innvandrerforeldre']);
  assert.strictEqual(r.shaped.categories.length, 17);
  assert.strictEqual(r.shaped.categories[0], '2010');
  assert.strictEqual(r.shaped.categories[16], '2026');
  var inn = r.shaped.series[0].data, nf = r.shaped.series[1].data;
  assert.ok(inn[16] > inn[0] && nf[16] > nf[0]);
  assert.ok(inn[16] > 900000 && inn[16] < 1500000, 'innvandrere ~ 1,0 mill.');
  assert.ok(nf[16] > 150000 && nf[16] < 400000);
  assert.strictEqual(nums(inn).length, 17);
});

// ---- innv-landbakgrunn-top10 ----
test('innv-landbakgrunn-top10: excludeCodes er et strukturert felt og dekker Norge og Uoppgitt', function () {
  var t = templates.getTemplate('innv-landbakgrunn-top10');
  assert.ok(Array.isArray(t.excludeCodes));
  assert.ok(t.excludeCodes.indexOf('000') >= 0 && t.excludeCodes.indexOf('990') >= 0);
  assert.strictEqual(t.top, 10);
  assert.strictEqual(t.chartType, 'hbar');
});

test('innv-landbakgrunn-top10: topp 10 etter siste periode, synkende, uten Norge/Uoppgitt', function () {
  var r = run('innv-landbakgrunn-top10', 'innv-landbakgrunn-top10');
  assert.strictEqual(r.parsed.dimensions[1].codes.length, 252);
  assert.strictEqual(r.raw.categories.length, 252);
  assert.strictEqual(r.shaped.categories.length, 10);
  assert.deepStrictEqual(r.shaped.categories.slice(0, 3), ['Polen', 'Ukraina', 'Litauen']);
  var d = r.shaped.series[0].data;
  for (var i = 1; i < d.length; i++) { assert.ok(d[i - 1] >= d[i]); }
  assert.strictEqual(d[0], 111740);
  assert.ok(d[9] > 20000, 'tiende største har > 20 000');
  ['Norge', 'Uoppgitt', 'Statsløs'].forEach(function (n) { assert.ok(r.shaped.categories.indexOf(n) < 0, n); });
});

test('innv-landbakgrunn-top10: utelatt kode kommer aldri med selv om den har høyeste verdi', function () {
  var t = templates.getTemplate('innv-landbakgrunn-top10');
  var parsed = { dimensions: [{ id: 'Landbakgrunn', codes: ['000', '990', '131', '148', '136'] }] };
  var data = { categories: ['Norge', 'Uoppgitt', 'Polen', 'Ukraina', 'Litauen'], series: [{ name: 'Innvandrere', data: [9e6, 99999, 3, 2, 1] }] };
  var out = ssb.shapeData(t, parsed, data);
  assert.deepStrictEqual(out.categories, ['Polen', 'Ukraina', 'Litauen']);
});

test('innv-landbakgrunn-top10: serier uten tall kommer sist / droppes, ikke i toppen', function () {
  var o = ssb.orderByLast({ categories: ['A', 'B', 'C'], series: [{ name: 's', data: [null, 4, 7] }] }, { top: 2 });
  assert.deepStrictEqual(o.categories, ['C', 'B']);
});

// ---- innv-andel-kommune ----
test('innv-andel-kommune: kun gyldige kommuner (4 siffer), topp 15 synkende, prosent plausibelt', function () {
  var r = run('innv-andel-kommune', 'innv-andel-kommune');
  assert.ok(r.raw.categories.length > 900, 'fixturen har alle regionkoder inkl. fylker og historiske');
  assert.strictEqual(r.shaped.categories.length, 15);
  var d = r.shaped.series[0].data;
  for (var i = 1; i < d.length; i++) { assert.ok(d[i - 1] >= d[i]); }
  assert.strictEqual(r.shaped.categories[0], 'Lørenskog');
  assert.strictEqual(d[0], 41.63);
  assert.ok(d[0] < 60 && d[14] > 20, 'andel mellom 20 og 60 prosent');
  // ingen fylker (2 siffer), «Hele landet», historiske eller uoppgitte regioner
  ['Hele landet', 'Østfold', 'Akershus', 'Viken (2020-2023)'].forEach(function (n) { assert.ok(r.shaped.categories.indexOf(n) < 0, n); });
  r.shaped.categories.forEach(function (c) { assert.ok(!/Uoppgitt|\(/.test(c), c); });
  assert.strictEqual(r.t.chartType, 'bar');
});

test('innv-andel-kommune: Region-aksen styres av malen (xDim Region), ingen regionvelger i appen', function () {
  var t = templates.getTemplate('innv-andel-kommune');
  assert.strictEqual(t.xDim, 'Region');
  assert.strictEqual(t.userChoices.indexOf('region'), -1, 'regionvalg gir ingen mening når regionen er x-aksen');
  assert.ok(t.userChoices.indexOf('period') >= 0);
});

// ---- okon-kpi ----
test('okon-kpi: 12-månedersendring for KPI, 120 måneder, mellom −5 og 15', function () {
  var r = run('okon-kpi', 'okon-kpi', 'kpi');
  assert.strictEqual(r.shaped.series.length, 1);
  assert.strictEqual(r.shaped.series[0].name, 'Konsumprisindeksen totalt (KPI)');
  assert.strictEqual(r.shaped.categories.length, 120);
  assert.ok(min(r.shaped.series[0].data) > -5 && max(r.shaped.series[0].data) < 15);
  assert.strictEqual(nums(r.shaped.series[0].data).length, 120);
});

test('okon-kpi: KPI-JAE-variant gir egen serie med egne tall', function () {
  var k = run('okon-kpi', 'okon-kpi', 'kpi');
  var j = run('okon-kpi-jae', 'okon-kpi', 'kpi-jae');
  assert.strictEqual(j.sel.KPIavledetSerie, 'KPI-JAE');
  assert.ok(/KPI-JAE/.test(j.shaped.series[0].name));
  assert.strictEqual(j.shaped.categories.length, 120);
  assert.ok(min(j.shaped.series[0].data) > -5 && max(j.shaped.series[0].data) < 15);
  var diff = 0;
  j.shaped.series[0].data.forEach(function (v, i) { if (v !== k.shaped.series[0].data[i]) { diff++; } });
  assert.ok(diff > 50, 'KPI-JAE avviker fra KPI i de fleste måneder');
});

// ---- okon-bnp ----
test('okon-bnp: årlig volumendring for Fastlands-Norge, 40 år, mellom −10 og 10', function () {
  var r = run('okon-bnp', 'okon-bnp');
  assert.strictEqual(r.shaped.categories.length, 40);
  assert.strictEqual(r.shaped.categories[39], '2025');
  assert.ok(/Fastlands-Norge/.test(r.shaped.series[0].name));
  assert.ok(min(r.shaped.series[0].data) > -10 && max(r.shaped.series[0].data) < 10);
  assert.strictEqual(r.t.chartType, 'bar');
});

// ---- okon-lonn ----
test('okon-lonn: prosentvis endring er plausibel og i prosent', function () {
  var r = run('okon-lonn', 'okon-lonn', 'prosent');
  assert.strictEqual(r.shaped.categories.length, 40);
  assert.ok(min(r.shaped.series[0].data) > -2 && max(r.shaped.series[0].data) < 15);
  var disp = templates.displayFor(r.t, 'prosent');
  assert.strictEqual(disp.unit, 'prosent endring fra året før');
  assert.strictEqual(disp.decimals, 1);
});

test('okon-lonn: kroner-varianten har kroner som enhet og 0 desimaler (ikke prosent)', function () {
  var r = run('okon-lonn-kroner', 'okon-lonn', 'kroner');
  assert.strictEqual(r.sel.ContentsCode, 'Arslonn');
  assert.ok(min(r.shaped.series[0].data) > 100000 && max(r.shaped.series[0].data) < 1000000);
  var disp = templates.displayFor(r.t, 'kroner');
  assert.strictEqual(disp.unit, 'kr');
  assert.strictEqual(disp.decimals, 0);
  // maler uten variantvisning beholder malens enhet
  var l = templates.getTemplate('arbeid-ledighet');
  assert.strictEqual(templates.displayFor(l, 'ujustert').unit, l.unit);
  assert.strictEqual(templates.displayFor(l, null).decimals, 1);
});

// ---- generelt ----
test('alle 8 maler: fixture gir minst 2 kategorier og ingen NaN', function () {
  [['arbeid-ledighet-sesongjustert', 'arbeid-ledighet', 'sesongjustert'], ['arbeid-sysselsatte-naring', 'arbeid-sysselsatte-naring'],
   ['innv-over-tid', 'innv-over-tid'], ['innv-landbakgrunn-top10', 'innv-landbakgrunn-top10'], ['innv-andel-kommune', 'innv-andel-kommune'],
   ['okon-kpi', 'okon-kpi', 'kpi'], ['okon-bnp', 'okon-bnp'], ['okon-lonn', 'okon-lonn', 'prosent']].forEach(function (c) {
    var r = run(c[0], c[1], c[2]);
    assert.ok(r.shaped.categories.length >= 2, c[1]);
    r.shaped.series.forEach(function (s) {
      assert.strictEqual(s.data.length, r.shaped.categories.length);
      s.data.forEach(function (v) { assert.ok(v === null || (typeof v === 'number' && !isNaN(v))); });
    });
  });
});

test('shapeData: valgmalene beholder topp 12 og sortering (uendret oppførsel)', function () {
  var r = run('valg-storting-parti', 'valg-storting-parti');
  assert.strictEqual(r.shaped.categories.length, 12);
  var o = ssb.orderByLast(r.raw, { top: 12 });
  assert.deepStrictEqual(r.shaped.categories, o.categories);
});

// ---- presentasjon: perioder og standard undertittel ----
test('ledighet og KPI: tidsaksen får norske månedsnavn, ikke SSB-koder', function () {
  ['arbeid-ledighet-sesongjustert', 'okon-kpi'].forEach(function (f) {
    var r = run(f, f === 'okon-kpi' ? 'okon-kpi' : 'arbeid-ledighet', f === 'okon-kpi' ? 'kpi' : 'sesongjustert');
    var out = format.formatTimeAxis(r.shaped);
    assert.strictEqual(out.categories.length, 120);
    assert.strictEqual(out.categories[0], 'nov. 2016');
    assert.strictEqual(out.categories[119], 'okt. 2026');
    out.categories.forEach(function (c) { assert.ok(!/M\d\d/.test(c), c); });
  });
  // årsakser (BNP) er uendret
  assert.strictEqual(format.formatTimeAxis(run('okon-bnp', 'okon-bnp').shaped).categories[39], '2025');
});

test('innv-andel-kommune: standard undertittel oppgir utvalgsregelen og settes ved malvalg', function () {
  var t = templates.getTemplate('innv-andel-kommune');
  assert.strictEqual(t.defaultSubtitle, 'Kommuner med høyest andel innvandrere (topp 15). Små kommuner kan ha høy andel.');
  assert.strictEqual(t.top, 15);
  assert.ok(t.defaultSubtitle.indexOf('topp ' + t.top) > 0);
  assert.strictEqual(templates.initialSubtitle(t), t.defaultSubtitle);
  assert.strictEqual(templates.initialSubtitle(templates.getTemplate('okon-bnp')), '');
  // siden bruker initialSubtitle ved malvalg og formatPeriod i status/periodevalg
  var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(html.indexOf('st.subtitle = S.templates.initialSubtitle(t)') > 0);
  assert.ok(html.indexOf('S.format.formatTimeAxis(data)') > 0);
  assert.ok(html.indexOf('S.format.formatPeriod(tid.codes[tid.codes.length - 1])') > 0);
  assert.ok(html.indexOf('opts.push([c, S.format.formatPeriod(c)])') > 0);
});

test('valgmalene har top: 12 i malen og oppgir det i standard undertittel', function () {
  var s = templates.getTemplate('valg-storting-parti'), k = templates.getTemplate('valg-kommune-parti');
  assert.strictEqual(s.top, 12);
  assert.strictEqual(k.top, 12);
  assert.strictEqual(templates.initialSubtitle(s), 'De 12 største partiene');
  assert.strictEqual(templates.initialSubtitle(k), 'De 12 største listene');
  // kommunemalen beholder 12 etter shapeData også uten hardkoding på mal-id
  var r = run('valg-kommune-parti', 'valg-kommune-parti');
  assert.ok(r.shaped.categories.length <= 12);
});

test('index.html: kontekstlinje, eksportlås, egen metadata-teller og lagret-kopi-tekst', function () {
  var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(html.indexOf('S.format.contextLine(') > 0);
  assert.ok(html.indexOf('App.data.context') > 0);
  assert.ok(html.indexOf('!App.data.checked') > 0, 'eksport er låst til grensesjekken er ferdig');
  assert.ok(html.indexOf('Grenseendringer ikke kontrollert') > 0);
  assert.ok(html.indexOf('mt !== App.metaToken') > 0);
  assert.ok(html.indexOf('S.ssb.staleLabel(res)') > 0);
  assert.ok(html.indexOf('(offline)') < 0);
});
