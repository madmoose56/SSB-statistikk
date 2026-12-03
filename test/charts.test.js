'use strict';
var test = require('node:test');
var assert = require('node:assert');
var charts = require('../js/charts.js');

function mk(n, withNull) {
  var cats = ['2020', '2021', '2022'];
  var series = [];
  for (var i = 0; i < n; i++) {
    series.push({ name: 'S' + i, data: [1000 + i, withNull && i === 0 ? null : 2000.5, 3000] });
  }
  return { categories: cats, series: series };
}
var base = { title: 'Tittel', chartType: 'line', unit: 'kr', decimals: 1, source: 'Kilde: SSB, tabell 08092 \u00b7 hentet 02.12.2026', aspect: '16:9', parties: false };
function o(extra) { var r = {}; Object.keys(base).forEach(function (k) { r[k] = base[k]; }); Object.keys(extra || {}).forEach(function (k) { r[k] = extra[k]; }); return r; }

test('to serier gir to series, animation av', function () {
  var opt = charts.buildOption(mk(2), o());
  assert.strictEqual(opt.series.length, 2);
  assert.strictEqual(opt.animation, false);
  assert.strictEqual(opt.series[0].type, 'line');
});

test('hbar bytter akser', function () {
  var opt = charts.buildOption(mk(1), o({ chartType: 'hbar' }));
  assert.strictEqual(opt.yAxis.type, 'category');
  assert.strictEqual(opt.xAxis.type, 'value');
  assert.strictEqual(opt.series[0].type, 'bar');
  var b = charts.buildOption(mk(1), o({ chartType: 'bar' }));
  assert.strictEqual(b.xAxis.type, 'category');
  assert.strictEqual(b.yAxis.type, 'value');
});

test('kildetekst ligger i graphic', function () {
  var opt = charts.buildOption(mk(1), o());
  assert.ok(JSON.stringify(opt.graphic).indexOf('Kilde: SSB, tabell 08092') >= 0);
});

test('subtitle gir title.subtext', function () {
  var opt = charts.buildOption(mk(1), o({ subtitle: 'Undertittel' }));
  assert.strictEqual(opt.title.subtext, 'Undertittel');
});

test('null forblir null, aldri 0, og connectNulls er false', function () {
  var opt = charts.buildOption(mk(2, true), o());
  assert.strictEqual(opt.series[0].data[1], null);
  assert.strictEqual(opt.series[0].connectNulls, false);
  var bar = charts.buildOption(mk(2, true), o({ chartType: 'bar' }));
  assert.strictEqual(bar.series[0].data[1], null);
});

test('tooltip viser ikke tilgjengelig for null og formaterer tall', function () {
  var opt = charts.buildOption(mk(2, true), o());
  var html = opt.tooltip.formatter([
    { seriesName: 'S0', value: null, marker: '', axisValueLabel: '2021' },
    { seriesName: 'S1', value: 2000.5, marker: '', axisValueLabel: '2021' }
  ]);
  assert.ok(html.indexOf('ikke tilgjengelig') >= 0);
  assert.ok(html.indexOf('2\u00a0000,5') >= 0);
  assert.strictEqual(opt.yAxis.axisLabel.formatter(1234.5), '1\u00a0234,5');
});

test('PARTY_COLORS har 10 partier og partyColor sl\u00e5r opp fulle navn', function () {
  ['Ap', 'H', 'FrP', 'SV', 'Sp', 'V', 'KrF', 'MDG', 'R', 'Andre'].forEach(function (k) {
    assert.ok(/^#[0-9A-Fa-f]{6}$/.test(charts.PARTY_COLORS[k]), k);
  });
  assert.strictEqual(Object.keys(charts.PARTY_COLORS).length, 10);
  assert.strictEqual(charts.partyColor('Arbeiderpartiet'), charts.PARTY_COLORS.Ap);
  assert.strictEqual(charts.partyColor('H\u00f8yre'), charts.PARTY_COLORS.H);
  assert.strictEqual(charts.partyColor('R\u00f8dt'), charts.PARTY_COLORS.R);
  assert.strictEqual(charts.partyColor('Miljøpartiet De Grønne'), charts.PARTY_COLORS.MDG);
  assert.strictEqual(charts.partyColor('Ap'), charts.PARTY_COLORS.Ap);
});

test('ukjent navn gir stabil farge fra fallbackPalette', function () {
  var c = charts.partyColor('Pensjonistpartiet');
  assert.ok(charts.fallbackPalette.indexOf(c) >= 0);
  assert.strictEqual(charts.partyColor('Pensjonistpartiet'), c);
});

test('parties:true bruker partyColor, ellers fallbackPalette i rekkef\u00f8lge', function () {
  var d = { categories: ['2021'], series: [{ name: 'Ap', data: [1] }, { name: 'H\u00f8yre', data: [2] }] };
  var p = charts.buildOption(d, o({ parties: true }));
  assert.strictEqual(p.series[0].itemStyle.color, charts.PARTY_COLORS.Ap);
  assert.strictEqual(p.series[1].itemStyle.color, charts.PARTY_COLORS.H);
  var n = charts.buildOption(d, o());
  assert.strictEqual(n.series[0].itemStyle.color, charts.fallbackPalette[0]);
  assert.strictEqual(n.series[1].itemStyle.color, charts.fallbackPalette[1]);
});

test('parti med bare null-data krasjer ikke', function () {
  var d = { categories: ['2017', '2021'], series: [{ name: 'Ap', data: [1, 2] }, { name: 'KrF', data: [null, null] }] };
  var opt = charts.buildOption(d, o({ parties: true, chartType: 'bar' }));
  assert.deepStrictEqual(opt.series[1].data, [null, null]);
});

test('exportSize', function () {
  assert.deepStrictEqual(charts.exportSize('16:9'), { width: 1920, height: 1080 });
  assert.deepStrictEqual(charts.exportSize('1:1'), { width: 1080, height: 1080 });
});

test('15 serier gir plain legend med 15 distinkte farger', function () {
  var opt = charts.buildOption(mk(15), o());
  assert.strictEqual(opt.series.length, 15);
  assert.notStrictEqual(opt.legend.type, 'scroll');
  var colors = {};
  opt.series.forEach(function (s) { colors[s.itemStyle.color] = true; });
  assert.strictEqual(Object.keys(colors).length, 15);
});

test('fallbackPalette har minst 15 unike farger', function () {
  var u = {};
  charts.fallbackPalette.forEach(function (c) { u[c] = true; });
  assert.ok(Object.keys(u).length >= 15);
});

['16:9', '1:1'].forEach(function (aspect) {
  test('lang tittel skyver legend og grid ned (' + aspect + ')', function () {
    var long = new Array(30).join('Veldig lang tittel ');
    var s = charts.buildOption(mk(3), o({ aspect: aspect, title: 'Kort', subtitle: 'Sub' }));
    var l = charts.buildOption(mk(3), o({ aspect: aspect, title: long, subtitle: long }));
    assert.ok(l.legend.top > s.legend.top);
    assert.ok(l.grid.top > s.grid.top);
    assert.ok(l.grid.top >= l.legend.top + l.legend.height);
  });
  test('mange serier gir høyere legend og lavere grid (' + aspect + ')', function () {
    var a = charts.buildOption(mk(2), o({ aspect: aspect }));
    var d15 = mk(15);
    d15.series.forEach(function (x, i) { x.name = 'Serie med langt navn nummer ' + i; });
    var b = charts.buildOption(d15, o({ aspect: aspect }));
    assert.ok(b.legend.height > a.legend.height);
    assert.ok(b.grid.top >= b.legend.top + b.legend.height);
    assert.ok(b.grid.top > a.grid.top);
  });
});

test('skriftst\u00f8rrelse avhenger av aspect, deterministisk', function () {
  var a = charts.buildOption(mk(1), o({ aspect: '16:9' }));
  var b = charts.buildOption(mk(1), o({ aspect: '1:1' }));
  assert.notStrictEqual(a.title.textStyle.fontSize, b.title.textStyle.fontSize);
  assert.strictEqual(JSON.stringify(charts.buildOption(mk(1), o())), JSON.stringify(a));
});

test('veldig lang tittel brytes med width og overflow', function () {
  var long = new Array(40).join('Veldig lang tittel ');
  var opt = charts.buildOption(mk(1), o({ title: long }));
  assert.strictEqual(opt.title.textStyle.overflow, 'break');
  assert.ok(opt.title.textStyle.width > 0);
  assert.strictEqual(opt.title.text, long);
});

test('partiesOnX: stolper får partifarge per kategori, tidligere serie lysere', function () {
  var d = { categories: ['Arbeiderpartiet', 'Høyre'], series: [{ name: '2021', data: [26, 20] }, { name: '2025', data: [28, 14] }] };
  var opt = charts.buildOption(d, o({ chartType: 'hbar', partiesOnX: true }));
  assert.strictEqual(opt.series[0].data[0].itemStyle.color, charts.PARTY_COLORS.Ap);
  assert.strictEqual(opt.series[1].data[1].itemStyle.color, charts.PARTY_COLORS.H);
  assert.strictEqual(opt.series[0].data[0].itemStyle.opacity, 0.45);
  assert.strictEqual(opt.series[1].data[0].itemStyle.opacity, 1);
  assert.strictEqual(opt.series[1].data[0].value, 28);
  assert.strictEqual(opt.legend.data.length, 2);
  assert.strictEqual(opt.legend.data[0].itemStyle.opacity, 0.45);
  assert.strictEqual(opt.legend.data[1].itemStyle.opacity, 1);
});

test('stolpediagram viser alle kategorietiketter (interval 0)', function () {
  var h = charts.buildOption(mk(1), o({ chartType: 'hbar' }));
  assert.strictEqual(h.yAxis.axisLabel.interval, 0);
  assert.ok(!h.yAxis.axisLabel.hideOverlap);
  var b = charts.buildOption(mk(1), o({ chartType: 'bar' }));
  assert.strictEqual(b.xAxis.axisLabel.interval, 0);
  var l = charts.buildOption(mk(1), o({ chartType: 'line' }));
  assert.strictEqual(l.xAxis.axisLabel.hideOverlap, true);
  assert.strictEqual(l.xAxis.axisLabel.showMaxLabel, true, 'siste periode skjules ikke');
});
