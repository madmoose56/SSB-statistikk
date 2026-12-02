(function (root, f) {
  if (typeof module === 'object' && module.exports) { module.exports = f(); }
  else { (root.SSBStat = root.SSBStat || {}).ssb = f(); }
})(this, function () {
  'use strict';

  var BASE = 'https://data.ssb.no/api/pxwebapi/v2';

  function buildDataUrl(tableId, selections) {
    var parts = ['lang=no', 'outputFormat=json-stat2'];
    var keys = Object.keys(selections || {});
    for (var i = 0; i < keys.length; i++) {
      var v = selections[keys[i]];
      var list = Object.prototype.toString.call(v) === '[object Array]' ? v : [v];
      var enc = [];
      for (var j = 0; j < list.length; j++) { enc.push(encodeURIComponent(list[j])); }
      parts.push('valueCodes[' + keys[i] + ']=' + enc.join(','));
    }
    return BASE + '/tables/' + encodeURIComponent(tableId) + '/data?' + parts.join('&');
  }

  function buildMetadataUrl(tableId) {
    return BASE + '/tables/' + encodeURIComponent(tableId) + '/metadata?lang=no';
  }

  function isMissing(json, idx) {
    var v = json.value[idx];
    if (v === null || v === undefined || v === '..' || typeof v !== 'number') { return true; }
    var st = json.status;
    if (st) {
      if (Object.prototype.toString.call(st) === '[object Array]') {
        if (st[idx] !== null && st[idx] !== undefined) { return true; }
      } else if (typeof st === 'object' && st[String(idx)] !== undefined && st[String(idx)] !== null) {
        return true;
      }
    }
    return false;
  }

  function parseJsonStat(json) {
    var dims = [];
    for (var i = 0; i < json.id.length; i++) {
      var id = json.id[i];
      var cat = json.dimension[id].category;
      var codes = [];
      var index = cat.index;
      if (Object.prototype.toString.call(index) === '[object Array]') {
        codes = index.slice();
      } else {
        var ks = Object.keys(index);
        for (var k = 0; k < ks.length; k++) { codes[index[ks[k]]] = ks[k]; }
      }
      var labels = [];
      for (var c = 0; c < codes.length; c++) {
        labels.push(cat.label && cat.label[codes[c]] !== undefined ? cat.label[codes[c]] : codes[c]);
      }
      dims.push({ id: id, label: json.dimension[id].label, codes: codes, labels: labels });
    }
    var values = [];
    for (var n = 0; n < json.value.length; n++) {
      values.push(isMissing(json, n) ? null : json.value[n]);
    }
    var px = (json.extension && json.extension.px) || {};
    return {
      label: json.label,
      updated: json.updated,
      tableId: px.tableid || '',
      dimensions: dims,
      values: values
    };
  }

  function toSeries(parsed, opts) {
    var dims = parsed.dimensions;
    var n = dims.length;
    var strides = [];
    var stride = 1;
    for (var i = n - 1; i >= 0; i--) { strides[i] = stride; stride *= dims[i].codes.length; }

    var xi = -1, si = -1, base = 0;
    for (var d = 0; d < n; d++) {
      if (dims[d].id === opts.xDim) { xi = d; }
      else if (dims[d].id === opts.seriesDim) { si = d; }
      else {
        var code = opts.fixed ? opts.fixed[dims[d].id] : undefined;
        var pos = code === undefined ? -1 : dims[d].codes.indexOf(code);
        if (pos < 0) {
          if (dims[d].codes.length === 1) { pos = 0; }
          else { throw new Error('Dimensjonen ' + dims[d].id + ' mangler fast verdi'); }
        }
        base += pos * strides[d];
      }
    }
    if (xi < 0 || si < 0) { throw new Error('Ukjent xDim eller seriesDim'); }

    var series = [];
    for (var s = 0; s < dims[si].codes.length; s++) {
      var data = [];
      for (var x = 0; x < dims[xi].codes.length; x++) {
        var v = parsed.values[base + s * strides[si] + x * strides[xi]];
        data.push(v === undefined ? null : v);
      }
      series.push({ name: dims[si].labels[s], data: data });
    }
    return { categories: dims[xi].labels.slice(), series: series };
  }

  // Tid-utvalg ut fra malens Tid, tabellens koder og valgt fra/til.
  // Eksplisitt liste med flere enn to perioder beholdes (kun delområde fra..til); ellers [fra, til] eller kodeområde for '*'.
  function tidSelection(tplTid, allCodes, from, to) {
    var isArr = Object.prototype.toString.call(tplTid) === '[object Array]';
    var pool = isArr && tplTid.length > 2 ? tplTid : allCodes;
    var a = pool.indexOf(from), b = pool.indexOf(to);
    if (a < 0 || b < 0) { return tplTid; }
    if (a > b) { var x = a; a = b; b = x; }
    if (isArr) {
      if (tplTid.length > 2) { return pool.slice(a, b + 1); }
      return a === b ? [pool[a]] : [pool[a], pool[b]];
    }
    if (tplTid === '*') { return (a === 0 && b === pool.length - 1) ? '*' : pool.slice(a, b + 1); }
    return [pool[b]];
  }

  function userError(msg) {
    var e = new Error(msg);
    e.userMessage = msg;
    return e;
  }

  function messageForStatus(status) {
    if (status === 429) { return 'SSB er opptatt, prøv igjen om litt'; }
    if (status === 400 || status === 404) { return 'Fant ikke tabellen – den kan være avsluttet'; }
    return 'Noe gikk galt hos SSB, prøv igjen senere';
  }

  function fetchTable(url, deps) {
    var cache = deps.cache;
    var now = deps.now || function () { return Date.now(); };
    var hit = cache.get(url);
    if (hit && now() - hit.savedAt < deps.ttlMs) {
      return Promise.resolve({ parsed: hit.value, savedAt: hit.savedAt, fromCache: true, stale: false });
    }

    function fail(err) {
      if (hit) {
        return { parsed: hit.value, savedAt: hit.savedAt, fromCache: true, stale: true };
      }
      if (!err || !err.userMessage) { throw userError('Noe gikk galt hos SSB, prøv igjen senere'); }
      throw err;
    }

    return deps.limiter.acquire().then(function () {
      return deps.fetch(url);
    }).then(function (res) {
      if (!res.ok) { throw userError(messageForStatus(res.status)); }
      return res.json().then(function (json) {
        var parsed = parseJsonStat(json);
        cache.set(url, parsed);
        return { parsed: parsed, savedAt: now(), fromCache: false, stale: false };
      });
    }, function () {
      throw userError('Ingen nettforbindelse');
    }).catch(fail);
  }

  return {
    buildDataUrl: buildDataUrl,
    buildMetadataUrl: buildMetadataUrl,
    parseJsonStat: parseJsonStat,
    toSeries: toSeries,
    tidSelection: tidSelection,
    fetchTable: fetchTable
  };
});
