(function (root, f) {
  if (typeof module === 'object' && module.exports) { module.exports = f(require('./format.js')); }
  else { (root.SSBStat = root.SSBStat || {}).charts = f(root.SSBStat && root.SSBStat.format); }
})(this, function (format) {
  'use strict';

  var PARTY_COLORS = {
    Ap: '#E4002B', H: '#0065F1', FrP: '#003D7C', SV: '#D6336C', Sp: '#00843D',
    V: '#00A19A', KrF: '#E8B100', MDG: '#6BAA2C', R: '#8B0000', Andre: '#9AA0A6'
  };

  var PARTY_ALIASES = {
    'arbeiderpartiet': 'Ap', 'h\u00f8yre': 'H', 'fremskrittspartiet': 'FrP',
    'sosialistisk venstreparti': 'SV', 'senterpartiet': 'Sp', 'venstre': 'V',
    'kristelig folkeparti': 'KrF', 'milj\u00f8partiet de gr\u00f8nne': 'MDG', 'r\u00f8dt': 'R',
    'andre': 'Andre', 'andre partier': 'Andre', 'andre lister': 'Andre', 'lokale lister': 'Andre'
  };

  var fallbackPalette = [
    '#1F77B4', '#E07B00', '#2CA02C', '#9467BD', '#8C564B',
    '#17A2B8', '#C2185B', '#7F7F7F', '#BCBD22', '#5C6BC0',
    '#00695C', '#F4511E', '#6D4C41', '#AD1457', '#827717'
  ];

  function hash(s) {
    var h = 0;
    for (var i = 0; i < s.length; i++) { h = (h * 31 + s.charCodeAt(i)) >>> 0; }
    return h;
  }

  function partyColor(name) {
    var s = String(name === null || name === undefined ? '' : name);
    if (Object.prototype.hasOwnProperty.call(PARTY_COLORS, s)) { return PARTY_COLORS[s]; }
    var key = PARTY_ALIASES[s.toLowerCase().replace(/^\s+|\s+$/g, '')];
    if (key) { return PARTY_COLORS[key]; }
    return fallbackPalette[hash(s) % fallbackPalette.length];
  }

  var NO_SCALE_NOTE = 'Kun valgår vises; aksen har ikke jevn tidsskala.';

  function exportSize(aspect) {
    return aspect === '1:1' ? { width: 1080, height: 1080 } : { width: 1920, height: 1080 };
  }

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function buildOption(data, opts) {
    opts = opts || {};
    var size = exportSize(opts.aspect);
    var square = opts.aspect === '1:1';
    var fs = square
      ? { title: 40, sub: 26, axis: 22, legend: 22, source: 20 }
      : { title: 44, sub: 28, axis: 24, legend: 24, source: 22 };
    var margin = 48;
    var decimals = opts.decimals === undefined ? 0 : opts.decimals;
    var unit = opts.unit ? '\u00a0' + opts.unit : '';
    var fmt = function (n) { return format.formatNumber(n, decimals); };
    var chartType = opts.chartType || 'line';
    var horizontal = chartType === 'hbar';
    var isLine = chartType === 'line';
    var categories = (data && data.categories) || [];
    var seriesIn = (data && data.series) || [];

    var onX = !!opts.partiesOnX && !isLine;
    var n = seriesIn.length;
    function seriesOpacity(i) { return onX && n > 1 && i < n - 1 ? 0.45 : 1; }

    var series = seriesIn.map(function (s, i) {
      var color = opts.parties ? partyColor(s.name) : fallbackPalette[i % fallbackPalette.length];
      var out = {
        name: s.name,
        type: isLine ? 'line' : 'bar',
        data: s.data.slice(),
        itemStyle: { color: color }
      };
      if (onX) {
        var op = seriesOpacity(i);
        out.itemStyle = { color: '#777777', opacity: op };
        out.data = s.data.map(function (v, k) {
          return { value: v, itemStyle: { color: partyColor(categories[k]), opacity: op } };
        });
      }
      if (isLine) {
        out.connectNulls = !!opts.connectGaps;
        out.symbol = 'circle';
        out.symbolSize = 8;
        out.lineStyle = { color: color, width: 4 };
      }
      return out;
    });

    // connectGaps bygger bro over null, men aldri over år der tallet mangler (status '..'):
    // slike serier deles i segmenter (samme navn og farge) som hvert for seg kobles over null.
    if (isLine && opts.connectGaps) {
      var split = [];
      series.forEach(function (out, i) {
        var st = seriesIn[i].status, cuts = [];
        (st || []).forEach(function (c, k) { if (c === '..') { cuts.push(k); } });
        if (!cuts.length) { split.push(out); return; }
        var bounds = [-1].concat(cuts).concat([out.data.length]);
        for (var b = 0; b < bounds.length - 1; b++) {
          var seg = {};
          Object.keys(out).forEach(function (key) { seg[key] = out[key]; });
          seg.data = out.data.map(function (v, k) { return k > bounds[b] && k < bounds[b + 1] ? v : null; });
          split.push(seg);
        }
      });
      series = split;
    }

    var catAxis = {
      type: 'category', data: categories,
      axisLabel: { fontSize: fs.axis, color: '#333' }
    };
    if (isLine) { catAxis.axisLabel.hideOverlap = true; catAxis.axisLabel.showMaxLabel = true; }
    else {
      catAxis.axisLabel.interval = 0;
      if (!horizontal && categories.length > 8) { catAxis.axisLabel.rotate = 30; }
    }
    var valAxis = {
      type: 'value',
      axisLabel: { fontSize: fs.axis, color: '#333', formatter: function (v) { return fmt(v); } },
      name: opts.unit || '',
      nameTextStyle: { fontSize: fs.axis, color: '#333' }
    };
    if (horizontal) {
      catAxis.inverse = true;
      // enheten midt under verdiaksen, ikke i enden der den kolliderer med siste tall
      valAxis.nameLocation = 'middle';
      valAxis.nameGap = fs.axis * 2 + 8;
    } else {
      // enheten starter ved aksen, så den ikke klippes mot venstre kant
      valAxis.nameTextStyle.align = 'left';
    }

    var titleWidth = size.width - 2 * margin;
    function lineCount(text, fontSize, width) {
      var total = 0;
      String(text || '').split('\n').forEach(function (line) {
        total += Math.max(1, Math.ceil(line.length * fontSize * 0.62 / width));
      });
      return Math.max(1, total);
    }
    var titleH = lineCount(opts.title, fs.title, titleWidth) * Math.round(fs.title * 1.3);
    var subH = opts.subtitle ? lineCount(opts.subtitle, fs.sub, titleWidth) * Math.round(fs.sub * 1.3) + 8 : 0;
    var legendTop = 24 + titleH + subH + 24;
    var legendLines = 1;
    var lineW = 0;
    seriesIn.forEach(function (s) {
      var w = 28 + 8 + String(s.name).length * fs.legend * 0.62 + 24;
      if (lineW > 0 && lineW + w > titleWidth) { legendLines++; lineW = 0; }
      lineW += w;
    });
    var legendH = seriesIn.length ? legendLines * Math.round(fs.legend * 1.5) : 0;
    var sourceH = lineCount(opts.source, fs.source, titleWidth) * Math.round(fs.source * 1.3);

    return {
      animation: false,
      backgroundColor: '#ffffff',
      color: fallbackPalette,
      title: {
        text: opts.title || '',
        subtext: opts.subtitle || undefined,
        left: margin, top: 24,
        textStyle: { fontSize: fs.title, fontWeight: 'bold', color: '#111', width: titleWidth, overflow: 'break' },
        subtextStyle: { fontSize: fs.sub, color: '#555', width: titleWidth, overflow: 'break' }
      },
      legend: {
        type: 'plain', top: legendTop, left: margin, right: margin, width: titleWidth, height: legendH,
        textStyle: { fontSize: fs.legend, color: '#333' },
        data: onX ? seriesIn.map(function (se, i) { return { name: se.name, itemStyle: { color: '#777777', opacity: seriesOpacity(i) } }; }) : undefined,
        itemWidth: 28, itemHeight: 16, pageIconSize: 16
      },
      grid: { left: margin, right: margin, top: legendTop + legendH + 32, bottom: sourceH + 72 + (horizontal && opts.unit ? fs.axis + 12 : 0), containLabel: true },
      tooltip: {
        trigger: horizontal ? 'item' : 'axis',
        formatter: function (params) {
          var list = Array.isArray(params) ? params : [params];
          if (!list.length) { return ''; }
          var head = esc(list[0].axisValueLabel !== undefined ? list[0].axisValueLabel : (list[0].name || ''));
          // delte linjesegmenter har samme navn: vis tall foran «ikke tilgjengelig», én rad per navn
          var byName = {}, order = [];
          list.forEach(function (p) {
            var vv = Array.isArray(p.value) ? p.value[p.value.length - 1] : p.value;
            var has = typeof vv === 'number' && !isNaN(vv);
            if (!(p.seriesName in byName)) { byName[p.seriesName] = { p: p, has: has }; order.push(p.seriesName); }
            else if (has && !byName[p.seriesName].has) { byName[p.seriesName] = { p: p, has: has }; }
          });
          list = order.map(function (nm) { return byName[nm].p; });
          var rows = list.map(function (p) {
            var v = p.value;
            if (Array.isArray(v)) { v = v[v.length - 1]; }
            var txt = (v === null || v === undefined || typeof v !== 'number' || isNaN(v))
              ? 'ikke tilgjengelig' : fmt(v) + unit;
            return (p.marker || '') + esc(p.seriesName) + ': ' + txt;
          });
          return head + '<br/>' + rows.join('<br/>');
        }
      },
      xAxis: horizontal ? valAxis : catAxis,
      yAxis: horizontal ? catAxis : valAxis,
      series: series,
      graphic: [{
        type: 'text',
        left: margin, bottom: 24,
        z: 100,
        style: { text: opts.source || '', fontSize: fs.source, fill: '#555', width: titleWidth, overflow: 'break' }
      }]
    };
  }

  return {
    buildOption: buildOption,
    exportSize: exportSize,
    NO_SCALE_NOTE: NO_SCALE_NOTE,
    partyColor: partyColor,
    PARTY_COLORS: PARTY_COLORS,
    fallbackPalette: fallbackPalette
  };
});
