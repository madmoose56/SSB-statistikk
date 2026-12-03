(function (root, f) {
  if (typeof module === 'object' && module.exports) { module.exports = f(require('./charts.js')); }
  else { (root.SSBStat = root.SSBStat || {}).exporter = f(root.SSBStat && root.SSBStat.charts); }
})(this, function (charts) {
  'use strict';

  var MAP = { '\u00e6': 'ae', '\u00f8': 'o', '\u00e5': 'a', '\u00e4': 'a', '\u00f6': 'o', '\u00fc': 'u', '\u00e9': 'e', '\u00e8': 'e' };

  function slug(s) {
    return String(s === undefined || s === null ? '' : s).toLowerCase()
      .replace(/[\u00e6\u00f8\u00e5\u00e4\u00f6\u00fc\u00e9\u00e8]/g, function (c) { return MAP[c]; })
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  // ssb-<mal-id>-16x9-2026-12-02.png (kun ASCII, små bokstaver)
  function fileName(template, aspect, ext, date) {
    var d = date || new Date();
    var id = slug(template && template.id) || 'diagram';
    var a = aspect === '1:1' ? '1x1' : '16x9';
    var e = slug(ext) || 'png';
    return 'ssb-' + id + '-' + a + '-' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '.' + e;
  }

  function dataUrlToBlob(url) {
    var m = /^data:([^;,]+)(;base64)?,(.*)$/.exec(url);
    if (!m) { throw new Error('Ugyldig data-URL'); }
    var bin = m[2] ? atob(m[3]) : decodeURIComponent(m[3]);
    var arr = new Uint8Array(bin.length), i;
    for (i = 0; i < bin.length; i++) { arr[i] = bin.charCodeAt(i); }
    return new Blob([arr], { type: m[1] });
  }

  // Sett width/height/viewBox på rot-svg og en hvit bakgrunnsrekt først.
  function finishSvg(svg, width, height) {
    var m = /<svg\b([^>]*)>/.exec(svg);
    if (!m) { return svg; }
    var attrs = m[1].replace(/\s(width|height|viewBox)="[^"]*"/g, '');
    if (!/xmlns=/.test(attrs)) { attrs += ' xmlns="http://www.w3.org/2000/svg"'; }
    var head = '<svg' + attrs + ' width="' + width + '" height="' + height + '" viewBox="0 0 ' + width + ' ' + height + '">' +
      '<rect x="0" y="0" width="' + width + '" height="' + height + '" fill="#ffffff"/>';
    return svg.slice(0, m.index) + head + svg.slice(m.index + m[0].length);
  }

  // PNG i nøyaktig eksportstørrelse (diagrammet er allerede tegnet i 1920x1080 / 1080x1080).
  function exportPng(chart, aspect) {
    return new Promise(function (resolve, reject) {
      try {
        var size = charts.exportSize(aspect);
        var url = chart.getDataURL({ type: 'png', pixelRatio: size.width / chart.getWidth(), backgroundColor: '#ffffff' });
        resolve(dataUrlToBlob(url));
      } catch (e) { reject(e); }
    });
  }

  function exportSvg(option, aspect) {
    var size = charts.exportSize(aspect);
    var c = root_echarts().init(null, null, { renderer: 'svg', ssr: true, width: size.width, height: size.height });
    try {
      var o = {}, k;
      for (k in option) { if (Object.prototype.hasOwnProperty.call(option, k)) { o[k] = option[k]; } }
      o.animation = false;
      o.backgroundColor = '#ffffff';
      c.setOption(o);
      return finishSvg(c.renderToSVGString(), size.width, size.height);
    } finally { c.dispose(); }
  }

  function root_echarts() {
    if (typeof window === 'undefined' || !window.echarts) { throw new Error('ECharts mangler'); }
    return window.echarts;
  }

  function copyPng(blob) {
    try {
      if (typeof ClipboardItem === 'undefined' || !navigator.clipboard || !navigator.clipboard.write) { return Promise.resolve(false); }
      return navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).then(function () { return true; }, function () { return false; });
    } catch (e) { return Promise.resolve(false); }
  }

  function download(blob, name) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  return {
    fileName: fileName, dataUrlToBlob: dataUrlToBlob, finishSvg: finishSvg,
    exportPng: exportPng, exportSvg: exportSvg, copyPng: copyPng, download: download
  };
});
