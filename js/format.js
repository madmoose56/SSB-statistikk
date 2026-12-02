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

  return { formatNumber: formatNumber, formatDate: formatDate };
});
