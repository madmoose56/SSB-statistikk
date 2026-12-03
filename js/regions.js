(function (root, f) {
  if (typeof module === 'object' && module.exports) { module.exports = f(); }
  else { (root.SSBStat = root.SSBStat || {}).regions = f(); }
})(this, function () {
  'use strict';

  var KLASS_BASE = 'https://data.ssb.no/api/klass/v1/classifications/';
  // KLASS-klassifikasjoner (verifisert mot data.ssb.no/api/klass/v1):
  // 131 = Standard for kommuneinndeling, 104 = Standard for fylkesinndeling.
  var CLASSIFICATIONS = { kommune: 131, fylke: 104 };
  var TTL_MS = 30 * 24 * 3600 * 1000;
  var FROM = '2005-01-01';
  var TO = '2099-12-31';

  // ---- sortering ----
  var ORDER = 'abcdefghijklmnopqrstuvwxyzæøå';
  function fallbackKey(s) {
    var out = '', i, c, n;
    s = String(s).toLowerCase()
      .replace(/[éèêë]/g, 'e').replace(/[áàâä]/g, 'a').replace(/[óòôö]/g, 'o')
      .replace(/ü/g, 'u').replace(/[íìî]/g, 'i').replace(/[úùû]/g, 'u');
    for (i = 0; i < s.length; i++) {
      c = s.charAt(i);
      n = ORDER.indexOf(c);
      out += n >= 0 ? String.fromCharCode(97 + n) : String.fromCharCode(32 + (c.charCodeAt(0) % 16)); // tegn før bokstaver
    }
    return out;
  }
  var nativeNb = (function () {
    try { return 'å'.localeCompare('z', 'nb') > 0 && 'ø'.localeCompare('å', 'nb') < 0; } catch (e) { return false; }
  })();
  function compareLabels(a, b) {
    var r;
    if (nativeNb) { r = a.localeCompare(b, 'nb'); }
    else {
      var ka = fallbackKey(a), kb = fallbackKey(b);
      r = ka < kb ? -1 : (ka > kb ? 1 : 0);
    }
    return r;
  }

  function regionOptions(parsedDim) {
    var codes = (parsedDim && parsedDim.codes) || [];
    var labels = (parsedDim && parsedDim.labels) || [];
    var out = [], i;
    for (i = 0; i < codes.length; i++) {
      out.push({ code: codes[i], label: labels[i] !== undefined && labels[i] !== null ? String(labels[i]) : String(codes[i]) });
    }
    out.sort(function (a, b) {
      var r = compareLabels(a.label, b.label);
      if (r !== 0) { return r; }
      return a.code < b.code ? -1 : (a.code > b.code ? 1 : 0);
    });
    return out;
  }

  // ---- regiontype ----
  // Antakelse: SSB-regionkoder skilles etter lengde. 4 sifre = kommune, 2 sifre = fylke,
  // "0" (Hele landet), bydeler (6 sifre) og andre koder gir ingen advarsel.
  // Eventuelt "K-"-prefiks (brukt i enkelte tabeller) fjernes først.
  function normalize(code) {
    return String(code === null || code === undefined ? '' : code).replace(/^K-/i, '');
  }
  function regionKind(code) {
    var c = normalize(code);
    if (/^\d{4}$/.test(c)) { return 'kommune'; }
    if (/^\d{2}$/.test(c)) { return 'fylke'; }
    return null;
  }

  // ---- KLASS-endringer -> [{code, year, kind}] ----
  // kind: 'sammenslått' (flere gamle koder -> én ny), 'delt' (én gammel kode -> flere nye),
  // 'nytt nummer' (1:1 med ny kode). Rene navneendringer (samme kode, ingen andre rader) ignoreres.
  function parseChanges(json) {
    var rows = (json && json.codeChanges) || [];
    var byYear = {}, i, r, y;
    for (i = 0; i < rows.length; i++) {
      r = rows[i];
      if (!r || !r.oldCode || !r.newCode || !r.changeOccurred) { continue; }
      y = parseInt(String(r.changeOccurred).slice(0, 4), 10);
      if (isNaN(y)) { continue; }
      (byYear[y] = byYear[y] || []).push(r);
    }
    var out = [], seen = {};
    function add(code, year, kind) {
      var k = code + '|' + year + '|' + kind;
      if (!seen[k]) { seen[k] = true; out.push({ code: code, year: year, kind: kind }); }
    }
    Object.keys(byYear).forEach(function (ys) {
      var year = parseInt(ys, 10), list = byYear[ys];
      var targets = {}, sources = {};
      list.forEach(function (c) {
        (targets[c.oldCode] = targets[c.oldCode] || {})[c.newCode] = true;
        (sources[c.newCode] = sources[c.newCode] || {})[c.oldCode] = true;
      });
      list.forEach(function (c) {
        var split = Object.keys(targets[c.oldCode]).length > 1;
        var merged = Object.keys(sources[c.newCode]).length > 1;
        if (c.oldCode === c.newCode) {
          if (split) { add(c.oldCode, year, 'delt'); }
          else if (merged) { add(c.oldCode, year, 'sammenslått'); }
          return;
        }
        add(c.oldCode, year, split ? 'delt' : (merged ? 'sammenslått' : 'nytt nummer'));
        add(c.newCode, year, merged ? 'sammenslått' : (split ? 'delt' : 'nytt nummer'));
      });
    });
    return out;
  }

  // ---- advarsel ----
  function joinYears(years) {
    if (years.length === 1) { return String(years[0]); }
    return years.slice(0, -1).join(', ') + ' og ' + years[years.length - 1];
  }

  // En region berøres når en endring skjedde i et år Y med fromYear < Y <= toYear
  // (endringer gjelder fra 1. januar Y, så en periode som starter i Y bruker allerede nye grenser).
  function boundaryWarning(regionCode, fromYear, toYear, changes) {
    var kind = regionKind(regionCode);
    if (!kind || !changes || !changes.length) { return null; }
    if (typeof fromYear !== 'number' || typeof toYear !== 'number' || isNaN(fromYear) || isNaN(toYear)) { return null; }
    var code = normalize(regionCode);
    var lo = Math.min(fromYear, toYear), hi = Math.max(fromYear, toYear);
    var groups = {}, order = [], i, c;
    for (i = 0; i < changes.length; i++) {
      c = changes[i];
      if (c.code !== code || !(c.year > lo && c.year <= hi)) { continue; }
      if (!groups[c.kind]) { groups[c.kind] = []; order.push(c.kind); }
      if (groups[c.kind].indexOf(c.year) < 0) { groups[c.kind].push(c.year); }
    }
    if (!order.length) { return null; }
    var noun = kind === 'kommune' ? 'Kommunen' : 'Fylket';
    var nr = kind === 'kommune' ? 'kommunenummer' : 'fylkesnummer';
    if (order.length === 1 && order[0] === 'nytt nummer') {
      groups['nytt nummer'].sort(function (a, b) { return a - b; });
      return 'Obs: ' + noun + ' fikk nytt ' + nr + ' i ' + joinYears(groups['nytt nummer']) +
        ' – eldre tall finnes under det gamle nummeret og kan mangle.';
    }
    var parts = order.map(function (k) { groups[k].sort(function (a, b) { return a - b; }); return k; });
    parts.sort(function (a, b) { return groups[a][0] - groups[b][0]; });
    var text = parts.map(function (k, idx) {
      var phrase = k === 'sammenslått' ? 'slått sammen i ' : (k === 'delt' ? 'delt i ' : 'nytt ' + nr + ' i ');
      var verb = k === 'nytt nummer' ? 'fikk ' : 'ble ';
      var prev = idx > 0 ? (parts[idx - 1] === 'nytt nummer' ? 'fikk ' : 'ble ') : null;
      return (idx === 0 ? noun + ' ' : '') + (verb === prev ? '' : verb) + phrase + joinYears(groups[k]);
    }).join(' og ');
    return 'Obs: ' + text + ' – tall før og etter er ikke direkte sammenlignbare.';
  }

  // ---- henting med cache ----
  function fetchChanges(classification, deps) {
    var id = CLASSIFICATIONS[classification];
    if (!id) { return Promise.reject(new Error('Ukjent klassifisering: ' + classification)); }
    deps = deps || {};
    var cache = deps.cache;
    var now = deps.now || function () { return Date.now(); };
    var key = 'klass:changes:' + id + ':' + FROM + ':' + TO;
    var hit = cache ? cache.get(key) : null;
    if (hit && now() - hit.savedAt < TTL_MS) { return Promise.resolve(hit.value); }
    var url = KLASS_BASE + id + '/changes?from=' + FROM + '&to=' + TO + '&language=nb';
    var start = deps.limiter ? deps.limiter.acquire() : Promise.resolve();
    return start.then(function () { return deps.fetch(url); }).then(function (res) {
      if (!res || !res.ok) { throw new Error('KLASS ' + (res && res.status)); }
      return res.json();
    }).then(function (json) {
      var changes = parseChanges(json);
      if (cache) { cache.set(key, changes); }
      return changes;
    }).catch(function (err) {
      if (hit) { return hit.value; }
      throw err;
    });
  }

  return {
    regionOptions: regionOptions,
    boundaryWarning: boundaryWarning,
    fetchChanges: fetchChanges,
    parseChanges: parseChanges,
    regionKind: regionKind
  };
});
