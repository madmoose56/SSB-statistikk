(function (root, f) {
  if (typeof module === 'object' && module.exports) { module.exports = f(); }
  else { (root.SSBStat = root.SSBStat || {}).format = f(); }
})(this, function () {
  'use strict';

  var NBSP = '\u00a0';

  function formatNumber(n, decimals) {
    if (n === null || n === undefined || typeof n !== 'number' || isNaN(n)) { return '\u2013'; }
    var negative = n < 0;
    var fixed = Math.abs(n).toFixed(decimals);
    var parts = fixed.split('.');
    var intPart = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
    var out = parts.length > 1 ? intPart + ',' + parts[1] : intPart;
    if (negative && Number(fixed) !== 0) { out = '-' + out; }
    return out;
  }

  function pad2(x) { return (x < 10 ? '0' : '') + x; }

  function formatDate(d) {
    return pad2(d.getDate()) + '.' + pad2(d.getMonth() + 1) + '.' + d.getFullYear();
  }

  // Norske månedsforkortelser (mars, juni og juli skrives ut, mai er kort nok).
  var MONTHS = ['jan.', 'feb.', 'mars', 'apr.', 'mai', 'juni', 'juli', 'aug.', 'sep.', 'okt.', 'nov.', 'des.'];

  // SSB-periodekode til visningstekst: 2026M10 -> 'okt. 2026', 2026K3 -> '3. kv. 2026'.
  // År (2021) og alt annet returneres uendret.
  function formatPeriod(code) {
    var s = String(code === null || code === undefined ? '' : code);
    var m = /^(\d{4})M(0[1-9]|1[0-2])$/.exec(s);
    if (m) { return MONTHS[parseInt(m[2], 10) - 1] + ' ' + m[1]; }
    m = /^(\d{4})K([1-4])$/.exec(s);
    if (m) { return m[2] + '. kv. ' + m[1]; }
    return s;
  }

  // Kopi av toSeries-data der kategoriene (tidsaksen) vises som lesbare perioder.
  function formatTimeAxis(data) {
    return {
      categories: data.categories.map(formatPeriod),
      series: data.series
    };
  }

  // Ikke-redigerbar kontekstlinje for diagrammet: region · periode · variant.
  // Region tas med når malen har regionvalg (ikke når regionene er x-aksen), perioden når
  // tidsdimensjonen ikke er på en akse og dataene har akkurat én periode, variant når malen har varianter.
  // ctx: { regionLabel, tidCodes (Tid-kodene i hentede data), variantLabel }.
  function contextLine(t, ctx) {
    var parts = [];
    ctx = ctx || {};
    if (t && t.selections && 'Region' in t.selections && t.xDim !== 'Region' && ctx.regionLabel) {
      parts.push(String(ctx.regionLabel));
    }
    if (t && t.xDim !== 'Tid' && t.seriesDim !== 'Tid' && ctx.tidCodes && ctx.tidCodes.length === 1) {
      parts.push(formatPeriod(ctx.tidCodes[0]));
    }
    if (t && t.variants && t.variants.length && ctx.variantLabel) { parts.push(String(ctx.variantLabel)); }
    return parts.join(' · ');
  }

  return { formatNumber: formatNumber, formatDate: formatDate, formatPeriod: formatPeriod, formatTimeAxis: formatTimeAxis, contextLine: contextLine };
});
