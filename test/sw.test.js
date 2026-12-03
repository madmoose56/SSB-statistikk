'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');

var root = path.join(__dirname, '..');
var sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

function precache() {
  var m = /var PRECACHE = \[([\s\S]*?)\];/.exec(sw);
  assert.ok(m, 'fant ikke PRECACHE i sw.js');
  var out = [];
  var re = /"([^"]+)"/g, x;
  while ((x = re.exec(m[1]))) { out.push(x[1]); }
  return out;
}

test('alle filer i precache finnes på disk', function () {
  precache().forEach(function (f) {
    assert.ok(fs.existsSync(path.join(root, f)), 'mangler ' + f);
  });
});

test('alt index.html trenger offline er i precache', function () {
  var list = precache();
  var need = ['index.html', 'personvern.html', 'support.html', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png'];
  var re = /<script[^>]+src="([^"]+)"/g, x;
  while ((x = re.exec(html))) {
    assert.ok(!/^https?:/.test(x[1]), 'ekstern script: ' + x[1]);
    need.push(x[1]);
  }
  ['manifest', 'apple-touch-icon'].forEach(function (rel) {
    var m = new RegExp('<link rel="' + rel + '" href="([^"]+)"').exec(html);
    assert.ok(m, 'fant ikke link ' + rel);
    need.push(m[1]);
  });
  need.forEach(function (f) { assert.ok(list.indexOf(f) >= 0, f + ' mangler i precache'); });
});

test('CACHE-versjon stemmer med Versjon N i index.html', function () {
  var c = /var CACHE = "ssbstat-v(\d+)"/.exec(sw);
  var v = /Versjon (\d+)/.exec(html);
  assert.ok(c && v);
  assert.strictEqual(c[1], v[1]);
});

test('sw.js blander seg ikke inn i data.ssb.no / andre opphav', function () {
  assert.ok(/url\.origin !== self\.location\.origin/.test(sw));
  assert.ok(!/fetch\(\s*["']https?:/.test(sw));
});

test('index.html registrerer sw.js kun på http(s) med relativ sti', function () {
  assert.ok(/serviceWorker\.register\('sw\.js'\)/.test(html));
  assert.ok(/location\.protocol/.test(html));
});

// ---- Atferdstester: sw.js evalueres i vm med falsk self/caches/fetch ----
var vm = require('vm');
var BASE = 'https://x.test/SSB-statistikk/';

function harness(seed) {
  var store = seed || {};
  var handlers = {};
  var waits = [];
  var net = { online: true, status: 200, calls: [] };
  function mk(url, status) { return { url: url, status: status || 200, ok: (status || 200) < 400, clone: function () { return this; } }; }
  function key(r) { return (typeof r === 'string' ? new URL(r, BASE).href : r.url).split('?')[0]; }
  var caches = {
    open: function (n) {
      store[n] = store[n] || {};
      return Promise.resolve({
        addAll: function (l) { l.forEach(function (u) { store[n][key(u)] = mk(key(u)); }); return Promise.resolve(); },
        put: function (r, x) { store[n][key(r)] = x; return Promise.resolve(); },
        match: function (r) { return Promise.resolve(store[n][key(r)]); }
      });
    },
    keys: function () { return Promise.resolve(Object.keys(store)); },
    delete: function (k) { delete store[k]; return Promise.resolve(true); },
    // skal aldri brukes av sw.js (soker i alle cacher)
    match: function () { throw new Error('caches.match er forbudt'); }
  };
  var ctx = {
    self: { location: { origin: 'https://x.test' }, addEventListener: function (t, f) { handlers[t] = f; },
      skipWaiting: function () { return Promise.resolve(); }, clients: { claim: function () { return Promise.resolve(); } } },
    caches: caches, URL: URL, Promise: Promise,
    fetch: function (r) {
      net.calls.push(r.url);
      if (!net.online) { return Promise.reject(new Error('offline')); }
      return Promise.resolve(mk(r.url, net.status));
    }
  };
  vm.createContext(ctx);
  vm.runInContext(sw, ctx);
  function life(name) {
    return new Promise(function (res, rej) { handlers[name]({ waitUntil: function (p) { p.then(res, rej); } }); });
  }
  function fetchEv(url, mode) {
    var out = {};
    handlers.fetch({ request: { method: 'GET', url: url, mode: mode || 'no-cors' },
      respondWith: function (p) { out.p = p; },
      waitUntil: function (p) { waits.push(p); } });
    return out.p;
  }
  // venter på alt e.waitUntil() i fetch-hendelser (bakgrunnsfylling av cachen)
  function settle() {
    var l = waits.splice(0);
    return Promise.all(l).then(function () { return new Promise(function (r) { setTimeout(r, 10); }); });
  }
  return { store: store, net: net, life: life, fetchEv: fetchEv, settle: settle };
}

test('install: precacher alle filer i appens cache', function () {
  var h = harness();
  return h.life('install').then(function () {
    assert.strictEqual(Object.keys(h.store['ssbstat-v2']).length, precache().length);
  });
});

test('activate: sletter bare gamle ssbstat-cacher, ikke andre apper', function () {
  var h = harness({ 'otherapp-v3': { a: 1 }, 'ssbstat-v0': {}, 'ssbstat-v2': {} });
  return h.life('activate').then(function () {
    assert.deepStrictEqual(Object.keys(h.store).sort(), ['otherapp-v3', 'ssbstat-v2']);
  });
});

test('fetch: data.ssb.no og andre opphav slippes til nettet', function () {
  var h = harness();
  assert.strictEqual(h.fetchEv('https://data.ssb.no/api/pxwebapi/v2/x'), undefined);
});

test('fetch: appfiler cache-først, og bare fra egen cache', function () {
  var h = harness({ 'otherapp-v3': { [BASE + 'js/ssb.js']: { url: 'annen' } } });
  return h.life('install').then(function () {
    h.net.online = false;
    return h.fetchEv(BASE + 'js/ssb.js');
  }).then(function (r) {
    assert.strictEqual(r.url, BASE + 'js/ssb.js');
    assert.strictEqual(h.net.calls.length, 0);
  });
});

test('fetch: navigasjon nettverk-først med cache-fallback offline', function () {
  var h = harness();
  return h.life('install').then(function () {
    h.net.online = false;
    return h.fetchEv(BASE, 'navigate');
  }).then(function (r) {
    assert.strictEqual(r.url, BASE);
  });
});

test('fetch: feilsvar (404/500) lagres ikke over god kopi', function () {
  var h = harness();
  return h.life('install').then(function () {
    var god = h.store['ssbstat-v2'][BASE + 'index.html'];
    h.net.status = 500;
    return h.fetchEv(BASE + 'index.html', 'navigate').then(function (r) {
      assert.strictEqual(r.status, 500);
      return new Promise(function (res) { setTimeout(res, 10); });
    }).then(function () {
      assert.strictEqual(h.store['ssbstat-v2'][BASE + 'index.html'], god);
    });
  });
});

test('fetch: vellykket navigasjon oppdaterer cachen', function () {
  var h = harness();
  return h.life('install').then(function () {
    return h.fetchEv(BASE + 'index.html', 'navigate');
  }).then(function () { return new Promise(function (res) { setTimeout(res, 10); }); })
    .then(function () { assert.strictEqual(h.store['ssbstat-v2'][BASE + 'index.html'].status, 200); });
});

// ---- selvhelbredelse når en søsterapp har slettet cachen vår ----
function wipe(h) { delete h.store['ssbstat-v2']; }

test('wiped cache: online navigasjon bygger precache opp igjen', function () {
  var h = harness();
  return h.life('install').then(function () {
    wipe(h);
    assert.strictEqual(h.store['ssbstat-v2'], undefined);
    return h.fetchEv(BASE, 'navigate');
  }).then(function () { return h.settle(); }).then(function () {
    var c = h.store['ssbstat-v2'];
    assert.ok(c, 'cache gjenopprettet');
    precache().forEach(function (f) {
      var u = new URL(f, BASE).href;
      assert.ok(c[u], 'mangler ' + f);
    });
  });
});

test('ufullstendig cache: navigasjon fyller bare på det som mangler', function () {
  var h = harness();
  return h.life('install').then(function () {
    delete h.store['ssbstat-v2'][BASE + 'js/ssb.js'];
    var god = h.store['ssbstat-v2'][BASE + 'js/cache.js'];
    return h.fetchEv(BASE, 'navigate').then(function () { return h.settle(); }).then(function () {
      assert.ok(h.store['ssbstat-v2'][BASE + 'js/ssb.js']);
      assert.strictEqual(h.store['ssbstat-v2'][BASE + 'js/cache.js'], god);
    });
  });
});

test('wiped cache: offline navigasjon prøver ikke å fylle (og kaster ikke)', function () {
  var h = harness();
  return h.life('install').then(function () {
    wipe(h);
    h.net.online = false;
    return h.fetchEv(BASE, 'navigate');
  }).then(function () { return h.settle(); }).then(function () {
    assert.ok(!h.store['ssbstat-v2'] || Object.keys(h.store['ssbstat-v2']).length === 0);
  });
});

test('miss for appfil: hentes og lagres i egen cache', function () {
  var h = harness();
  return h.life('install').then(function () {
    delete h.store['ssbstat-v2'][BASE + 'js/ssb.js'];
    return h.fetchEv(BASE + 'js/ssb.js');
  }).then(function (r) {
    assert.strictEqual(r.status, 200);
    return h.settle();
  }).then(function () {
    assert.strictEqual(h.store['ssbstat-v2'][BASE + 'js/ssb.js'].status, 200);
    assert.strictEqual(h.net.calls.length, 1);
  });
});

test('miss for appfil: feilsvar (404) lagres ikke', function () {
  var h = harness();
  return h.life('install').then(function () {
    delete h.store['ssbstat-v2'][BASE + 'js/ssb.js'];
    h.net.status = 404;
    return h.fetchEv(BASE + 'js/ssb.js');
  }).then(function (r) {
    assert.strictEqual(r.status, 404);
    return h.settle();
  }).then(function () {
    assert.strictEqual(h.store['ssbstat-v2'][BASE + 'js/ssb.js'], undefined);
  });
});

test('data.ssb.no berøres fortsatt ikke (ingen cache åpnet, ingen respondWith)', function () {
  var h = harness();
  var before = Object.keys(h.store).length;
  assert.strictEqual(h.fetchEv('https://data.ssb.no/api/pxwebapi/v2/tables/1/data'), undefined);
  assert.strictEqual(Object.keys(h.store).length, before);
  assert.strictEqual(h.net.calls.length, 0);
});

test('søsterapps cacher røres aldri ved helbredelse', function () {
  var h = harness({ 'ruteinfo-v9': { a: 1 } });
  return h.fetchEv(BASE, 'navigate'), h.settle().then(function () {
    assert.deepStrictEqual(h.store['ruteinfo-v9'], { a: 1 });
  });
});
