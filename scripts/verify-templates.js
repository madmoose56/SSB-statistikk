'use strict';
// Kontrollerer malregisteret mot SSBs metadata (live). Kjør manuelt: node scripts/verify-templates.js
// Kun metadata-kall, maks 1 kall per 2 s. Exit 1 ved avvik.
var ssb = require('../js/ssb.js');
var T = require('../js/templates.js');

var DELAY_MS = 2000;
var MAX_AGE_YEARS = 3;

function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

// Slutt på en periodekode som 2023, 2026M10 eller 2026K3, som Date (UTC).
function periodEnd(code) {
  var m;
  if ((m = /^(\d{4})$/.exec(code))) { return new Date(Date.UTC(+m[1], 11, 31)); }
  if ((m = /^(\d{4})M(\d{2})$/.exec(code))) { return new Date(Date.UTC(+m[1], +m[2], 0)); }
  if ((m = /^(\d{4})K([1-4])$/.exec(code))) { return new Date(Date.UTC(+m[1], +m[2] * 3, 0)); }
  return null;
}

function listOf(v) { return Array.isArray(v) ? v : [v]; }

// '*' og uttrykk som top(1) kan ikke sjekkes mot kodelisten.
function isExpression(code) { return code === '*' || /[()]/.test(code); }

function checkTemplate(t, meta, now) {
  var errs = [];
  var dims = meta.dimension || {};
  if (/avslutta|avsluttet/i.test(meta.label || '')) { errs.push('avslutta serie i label: ' + meta.label); }

  function codesOf(dim) { return Object.keys(dims[dim].category.index); }

  function checkSelections(sel, where) {
    Object.keys(sel).forEach(function (dim) {
      if (!dims[dim]) { errs.push(where + ': ukjent dimensjon ' + dim); return; }
      var have = codesOf(dim);
      listOf(sel[dim]).forEach(function (c) {
        if (isExpression(c)) { return; }
        if (have.indexOf(c) < 0) { errs.push(where + ': ukjent kode ' + dim + '=' + c); }
      });
    });
  }

  checkSelections(t.selections, 'selections');
  (t.variants || []).forEach(function (v) { checkSelections(v.selections, 'variant ' + v.id); });
  [['xDim', t.xDim], ['seriesDim', t.seriesDim]].forEach(function (p) {
    if (!dims[p[1]]) { errs.push(p[0] + ': ukjent dimensjon ' + p[1]); }
  });

  if (!/historisk/i.test(t.notes || '')) {
    var tidDim = dims.Tid;
    if (!tidDim) { errs.push('mangler Tid-dimensjon'); }
    else {
      var codes = codesOf('Tid');
      var last = codes[codes.length - 1];
      var end = periodEnd(last);
      if (!end) { errs.push('ukjent periodeformat: ' + last); }
      else {
        var limit = new Date(now.getTime());
        limit.setUTCFullYear(limit.getUTCFullYear() - MAX_AGE_YEARS);
        if (end < limit) { errs.push('siste periode ' + last + ' er eldre enn ' + MAX_AGE_YEARS + ' år'); }
      }
    }
  }
  return errs;
}

function fetchMeta(tableId) {
  return fetch(ssb.buildMetadataUrl(tableId)).then(function (res) {
    if (!res.ok) { throw new Error('HTTP ' + res.status); }
    return res.json();
  });
}

function main() {
  var cache = {};
  var failed = 0;
  var calls = 0;
  var now = new Date();
  var chain = Promise.resolve();
  T.TEMPLATES.forEach(function (t) {
    chain = chain.then(function () {
      var p;
      if (cache[t.tableId]) { p = Promise.resolve(cache[t.tableId]); }
      else {
        p = (calls++ > 0 ? sleep(DELAY_MS) : Promise.resolve()).then(function () {
          return fetchMeta(t.tableId);
        }).then(function (m) { cache[t.tableId] = m; return m; });
      }
      return p.then(function (meta) {
        var errs = checkTemplate(t, meta, now);
        if (errs.length) { failed++; console.log('FEIL ' + t.id + ' (' + t.tableId + ')'); errs.forEach(function (e) { console.log('   - ' + e); }); }
        else { console.log('OK   ' + t.id + ' (' + t.tableId + ') ' + meta.label.slice(0, 70)); }
      }, function (e) {
        failed++;
        console.log('FEIL ' + t.id + ' (' + t.tableId + '): ' + e.message);
      });
    });
  });
  return chain.then(function () {
    console.log(failed ? failed + ' mal(er) med avvik' : 'Alle ' + T.TEMPLATES.length + ' maler OK');
    process.exit(failed ? 1 : 0);
  });
}

if (require.main === module) { main(); }
module.exports = { checkTemplate: checkTemplate, periodEnd: periodEnd };
