'use strict';
var test = require('node:test');
var assert = require('node:assert');
var T = require('../js/templates.js');

var THEMES = ['valg', 'arbeid', 'innvandring', 'okonomi'];
var CHARTS = ['line', 'bar', 'hbar'];

test('11 maler fordelt 3/2/3/3', function () {
  assert.strictEqual(T.TEMPLATES.length, 11);
  assert.strictEqual(T.byTheme('valg').length, 3);
  assert.strictEqual(T.byTheme('arbeid').length, 2);
  assert.strictEqual(T.byTheme('innvandring').length, 3);
  assert.strictEqual(T.byTheme('okonomi').length, 3);
  assert.deepStrictEqual(T.byTheme('finnes-ikke'), []);
});

test('unike id-er og getTemplate', function () {
  var seen = {};
  T.TEMPLATES.forEach(function (t) {
    assert.ok(!seen[t.id], 'duplisert id ' + t.id);
    seen[t.id] = true;
    assert.strictEqual(T.getTemplate(t.id), t);
  });
  assert.strictEqual(T.getTemplate('nope'), undefined);
});

test('alle maler har påkrevde felt', function () {
  T.TEMPLATES.forEach(function (t) {
    assert.ok(THEMES.indexOf(t.theme) >= 0, t.id + ' tema');
    assert.ok(/^\d{5}$/.test(t.tableId), t.id + ' tableId');
    assert.ok(t.title && t.xDim && t.seriesDim && t.unit, t.id + ' felt');
    assert.ok(CHARTS.indexOf(t.chartType) >= 0, t.id + ' chartType');
    assert.strictEqual(typeof t.decimals, 'number');
    assert.ok(Array.isArray(t.userChoices), t.id + ' userChoices');
    assert.ok(t.selections && typeof t.selections === 'object', t.id + ' selections');
    assert.notStrictEqual(t.tableId, '03013', t.id + ' bruker avsluttet serie');
  });
});

test('varianter har id, label og selections', function () {
  T.TEMPLATES.forEach(function (t) {
    (t.variants || []).forEach(function (v) {
      assert.ok(v.id && v.label && v.selections, t.id + ' variant');
    });
    if (t.userChoices.indexOf('variant') >= 0) {
      assert.ok(t.variants && t.variants.length > 0, t.id + ' mangler variants');
    }
  });
});

var V = require('../scripts/verify-templates.js');

function fakeMeta(label, lastTid) {
  return {
    label: label,
    dimension: {
      Tid: { category: { index: { '2020': 0, '2021': 1 }, label: {} } },
      Kode: { category: { index: { a: 0, b: 1 }, label: {} } }
    }
  };
}
var base = { selections: { Kode: 'a', Tid: 'top(1)' }, xDim: 'Tid', seriesDim: 'Kode' };
var NOW = new Date(Date.UTC(2026, 11, 3));

test('verify: gyldig mal gir ingen feil', function () {
  var m = fakeMeta('1: Test 2020-2021');
  m.dimension.Tid.category.index['2025'] = 2;
  assert.deepStrictEqual(V.checkTemplate(base, m, NOW), []);
});

test('verify: avslutta serie, ukjent kode og gammel periode gir feil', function () {
  var m = fakeMeta('1: Test (avslutta serie)');
  var t = { selections: { Kode: 'x' }, xDim: 'Tid', seriesDim: 'Nope' };
  var errs = V.checkTemplate(t, m, NOW).join('|');
  assert.ok(/avslutta/.test(errs));
  assert.ok(/ukjent kode Kode=x/.test(errs));
  assert.ok(/seriesDim/.test(errs));
  assert.ok(/eldre enn 3 år/.test(errs));
});

test('verify: notes historisk hopper over aldersjekk', function () {
  var t = { selections: base.selections, xDim: 'Tid', seriesDim: 'Kode', notes: 'historisk serie' };
  assert.deepStrictEqual(V.checkTemplate(t, fakeMeta('1: Test'), NOW), []);
});

test('verify: periodEnd tolker år, måned og kvartal', function () {
  assert.strictEqual(V.periodEnd('2023').toISOString().slice(0, 10), '2023-12-31');
  assert.strictEqual(V.periodEnd('2026M10').toISOString().slice(0, 10), '2026-10-31');
  assert.strictEqual(V.periodEnd('2026K3').toISOString().slice(0, 10), '2026-09-30');
  assert.strictEqual(V.periodEnd('xx'), null);
});
