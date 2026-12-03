'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');
var cacheMod = require('../js/cache.js');
var ssb = require('../js/ssb.js');

var JSON_FIXTURE = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'kpi-jsonstat2.json'), 'utf8'));

function fakeStorage(opts) {
  var data = {};
  return {
    data: data,
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
    setItem: function (k, v) {
      if (opts && opts.throwOnSet) { var e = new Error('full'); e.name = 'QuotaExceededError'; throw e; }
      data[k] = String(v);
    }
  };
}

function fakeClock(start) {
  var t = start || 1000000;
  return { now: function () { return t; }, advance: function (ms) { t += ms; }, set: function (v) { t = v; } };
}

function okResponse(json) {
  return { ok: true, status: 200, json: function () { return Promise.resolve(json); } };
}
function statusResponse(status) {
  return { ok: false, status: status, json: function () { return Promise.resolve({}); } };
}
function noLimit() { return { acquire: function () { return Promise.resolve(); } }; }

function setup(fetchImpl) {
  var clock = fakeClock();
  var storage = fakeStorage();
  var calls = { n: 0 };
  var deps = {
    fetch: function (url) { calls.n++; return fetchImpl(url); },
    cache: cacheMod.createCache({ storage: storage, now: clock.now }),
    limiter: noLimit(),
    ttlMs: 60000,
    now: clock.now
  };
  return { clock: clock, storage: storage, calls: calls, deps: deps };
}

test('cache: get/set rundtur med savedAt, og null når tom', function () {
  var clock = fakeClock(5000);
  var c = cacheMod.createCache({ storage: fakeStorage(), now: clock.now });
  assert.strictEqual(c.get('x'), null);
  c.set('x', { a: 1 });
  assert.deepStrictEqual(c.get('x'), { value: { a: 1 }, savedAt: 5000 });
});

test('cache: set svelger QuotaExceededError', function () {
  var c = cacheMod.createCache({ storage: fakeStorage({ throwOnSet: true }), now: fakeClock().now });
  assert.doesNotThrow(function () { c.set('x', 1); });
  assert.strictEqual(c.get('x'), null);
});

test('cache: get tåler ugyldig JSON', function () {
  var s = fakeStorage();
  s.setItem('x', '{ikke json');
  var c = cacheMod.createCache({ storage: s, now: fakeClock().now });
  assert.strictEqual(c.get('x'), null);
});

test('fetchTable: andre kall innen ttl gir fromCache uten fetch', async function () {
  var t = setup(function () { return Promise.resolve(okResponse(JSON_FIXTURE)); });
  var r1 = await ssb.fetchTable('http://u/1', t.deps);
  assert.strictEqual(r1.fromCache, false);
  assert.strictEqual(r1.stale, false);
  assert.strictEqual(r1.parsed.label, ssb.parseJsonStat(JSON_FIXTURE).label);
  t.clock.advance(1000);
  var r2 = await ssb.fetchTable('http://u/1', t.deps);
  assert.strictEqual(r2.fromCache, true);
  assert.strictEqual(r2.stale, false);
  assert.strictEqual(r2.savedAt, r1.savedAt);
  assert.strictEqual(t.calls.n, 1);
});

test('fetchTable: utløpt cache hentes på nytt', async function () {
  var t = setup(function () { return Promise.resolve(okResponse(JSON_FIXTURE)); });
  await ssb.fetchTable('http://u/1', t.deps);
  t.clock.advance(60001);
  var r = await ssb.fetchTable('http://u/1', t.deps);
  assert.strictEqual(r.fromCache, false);
  assert.strictEqual(t.calls.n, 2);
});

test('fetchTable: fetch kaster og utløpt cache finnes gir stale uten exception', async function () {
  var fail = false;
  var t = setup(function () {
    return fail ? Promise.reject(new TypeError('nett')) : Promise.resolve(okResponse(JSON_FIXTURE));
  });
  var r1 = await ssb.fetchTable('http://u/1', t.deps);
  t.clock.advance(120000);
  fail = true;
  var r2 = await ssb.fetchTable('http://u/1', t.deps);
  assert.strictEqual(r2.stale, true);
  assert.strictEqual(r2.fromCache, true);
  assert.strictEqual(r2.savedAt, r1.savedAt);
  assert.strictEqual(r2.parsed.label, r1.parsed.label);
});

test('fetchTable: HTTP-feil med utløpt cache gir stale', async function () {
  var status = 200;
  var t = setup(function () {
    return Promise.resolve(status === 200 ? okResponse(JSON_FIXTURE) : statusResponse(status));
  });
  await ssb.fetchTable('http://u/1', t.deps);
  t.clock.advance(120000);
  status = 429;
  var r = await ssb.fetchTable('http://u/1', t.deps);
  assert.strictEqual(r.stale, true);
});

test('fetchTable: ingen nettforbindelse uten cache', async function () {
  var t = setup(function () { return Promise.reject(new TypeError('nett')); });
  await assert.rejects(ssb.fetchTable('http://u/1', t.deps), function (e) {
    return e.userMessage === 'Ingen nettforbindelse';
  });
});

test('fetchTable: 429 uten cache gir opptatt-melding', async function () {
  var t = setup(function () { return Promise.resolve(statusResponse(429)); });
  await assert.rejects(ssb.fetchTable('http://u/1', t.deps), function (e) {
    return e.userMessage === 'SSB er opptatt, prøv igjen om litt';
  });
});

test('fetchTable: 400 og 404 gir avsluttet-melding', async function () {
  var codes = [400, 404];
  for (var i = 0; i < codes.length; i++) {
    var t = setup(function () { return Promise.resolve(statusResponse(codes[i])); });
    await assert.rejects(ssb.fetchTable('http://u/1', t.deps), function (e) {
      return e.userMessage === 'Fant ikke tabellen – den kan være avsluttet';
    });
  }
});

test('fetchTable: andre statuskoder gir generell melding', async function () {
  var t = setup(function () { return Promise.resolve(statusResponse(500)); });
  await assert.rejects(ssb.fetchTable('http://u/1', t.deps), function (e) {
    return typeof e.userMessage === 'string' && e.userMessage.length > 0;
  });
});

test('fetchTable: kaller limiter.acquire før fetch', async function () {
  var order = [];
  var t = setup(function () { order.push('fetch'); return Promise.resolve(okResponse(JSON_FIXTURE)); });
  t.deps.limiter = { acquire: function () { order.push('acquire'); return Promise.resolve(); } };
  await ssb.fetchTable('http://u/1', t.deps);
  assert.deepStrictEqual(order, ['acquire', 'fetch']);
});

test('limiter: 31. kall venter til klokken er flyttet 60 s', async function () {
  var clock = fakeClock();
  var sleeps = [];
  var limiter = cacheMod.createLimiter({
    max: 30, windowMs: 60000, now: clock.now,
    sleep: function (ms) { sleeps.push(ms); clock.advance(ms); return Promise.resolve(); }
  });
  for (var i = 0; i < 30; i++) { await limiter.acquire(); }
  assert.strictEqual(sleeps.length, 0);
  var start = clock.now();
  await limiter.acquire();
  assert.strictEqual(sleeps.length, 1);
  assert.ok(clock.now() - start >= 60000);
});

function badBodies() {
  return [
    { name: 'json() avvises', res: { ok: true, status: 200, json: function () { return Promise.reject(new SyntaxError('x')); } } },
    { name: 'ugyldig JSON-stat', res: okResponse({ foo: 1 }) }
  ];
}

test('fetchTable: json()/parse-feil uten cache gir userMessage', async function () {
  var cases = badBodies();
  for (var i = 0; i < cases.length; i++) {
    var res = cases[i].res;
    var t = setup(function () { return Promise.resolve(res); });
    await assert.rejects(ssb.fetchTable('http://u/1', t.deps), function (e) {
      return e.userMessage === 'Noe gikk galt hos SSB, prøv igjen senere';
    }, cases[i].name);
  }
});

test('fetchTable: json()/parse-feil med utløpt cache gir stale', async function () {
  var cases = badBodies();
  for (var i = 0; i < cases.length; i++) {
    var bad = false;
    var res = cases[i].res;
    var t = setup(function () { return Promise.resolve(bad ? res : okResponse(JSON_FIXTURE)); });
    await ssb.fetchTable('http://u/1', t.deps);
    t.clock.advance(120000);
    bad = true;
    var r = await ssb.fetchTable('http://u/1', t.deps);
    assert.strictEqual(r.stale, true, cases[i].name);
  }
});

// ---- prefiks, opprydding og kvote ----
function fullStorage(opts) {
  // lagring med nøkkelopplisting og valgfri kvote (maks antall nøkler)
  var data = {};
  var s = {
    data: data,
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
    setItem: function (k, v) {
      if (opts && opts.max && !Object.prototype.hasOwnProperty.call(data, k) && Object.keys(data).length >= opts.max) {
        var e = new Error('full'); e.name = 'QuotaExceededError'; throw e;
      }
      data[k] = String(v);
    },
    removeItem: function (k) { delete data[k]; },
    key: function (i) { var ks = Object.keys(data); return i < ks.length ? ks[i] : null; }
  };
  Object.defineProperty(s, 'length', { get: function () { return Object.keys(data).length; } });
  return s;
}
var DAY = 24 * 3600 * 1000;

test('cache: alle nøkler får prefikset ssbstat:, kallestedene bruker rå nøkler', function () {
  var st = fullStorage();
  var c = cacheMod.createCache({ storage: st, now: fakeClock(7).now });
  c.set('https://data.ssb.no/x', 1);
  assert.deepStrictEqual(Object.keys(st.data), ['ssbstat:https://data.ssb.no/x']);
  assert.strictEqual(c.get('https://data.ssb.no/x').value, 1);
  assert.strictEqual(cacheMod.PREFIX, 'ssbstat:');
});

test('prune: sletter egne oppføringer eldre enn 30 dager, aldri andre nøkler', function () {
  var clock = fakeClock(100 * DAY);
  var st = fullStorage();
  var c = cacheMod.createCache({ storage: st, now: clock.now });
  st.setItem('ssbstat:gammel', JSON.stringify({ savedAt: 100 * DAY - 31 * DAY, value: 1 }));
  st.setItem('ssbstat:ny', JSON.stringify({ savedAt: 100 * DAY - 5 * DAY, value: 1 }));
  st.setItem('ssbstat:ødelagt', '{ikke json');
  st.setItem('annen-app', 'x');
  st.setItem('theme', 'dark');
  c.prune();
  assert.deepStrictEqual(Object.keys(st.data).sort(), ['annen-app', 'ssbstat:ny', 'theme']);
});

test('prune: fjerner gamle uprefiksede SSB-data-URL-er og klass:changes:, men ikke andre nøkler', function () {
  var st = fullStorage();
  var c = cacheMod.createCache({ storage: st, now: fakeClock(5 * DAY).now });
  st.setItem('https://data.ssb.no/api/pxwebapi/v2/tables/1/data?x=1', '{}');
  st.setItem('klass:changes:131:2005-01-01:2099-12-31', '[]');
  st.setItem('https://annen.no/api', '{}');
  st.setItem('ruteinfo:state', '{}');
  c.prune();
  assert.deepStrictEqual(Object.keys(st.data).sort(), ['https://annen.no/api', 'ruteinfo:state']);
});

test('prune: tåler lagring uten key/length/removeItem', function () {
  var c = cacheMod.createCache({ storage: fakeStorage(), now: fakeClock().now });
  assert.doesNotThrow(function () { c.prune(); });
});

test('set ved full kvote: gamle egne oppføringer ryddes først, andre nøkler beholdes', function () {
  var clock = fakeClock(100 * DAY);
  var st = fullStorage({ max: 3 });
  var c = cacheMod.createCache({ storage: st, now: clock.now });
  st.setItem('annen-app', 'x');
  st.setItem('ssbstat:gammel', JSON.stringify({ savedAt: 1, value: 1 }));
  st.setItem('ssbstat:nyere', JSON.stringify({ savedAt: 99 * DAY, value: 1 }));
  c.set('ny', 2);
  assert.ok(st.data['ssbstat:ny']);
  assert.ok(st.data['annen-app']);
  assert.ok(st.data['ssbstat:nyere']);
  assert.ok(!st.data['ssbstat:gammel']);
});

test('set ved full kvote: er alt ferskt, slettes de eldste egne én og én', function () {
  var clock = fakeClock(100 * DAY);
  var st = fullStorage({ max: 3 });
  var c = cacheMod.createCache({ storage: st, now: clock.now });
  st.setItem('annen-app', 'x');
  st.setItem('ssbstat:a', JSON.stringify({ savedAt: 99 * DAY, value: 1 }));
  st.setItem('ssbstat:b', JSON.stringify({ savedAt: 98 * DAY, value: 1 }));
  c.set('ny', 2);
  assert.ok(st.data['ssbstat:ny']);
  assert.ok(!st.data['ssbstat:b'], 'eldste slettet');
  assert.ok(st.data['ssbstat:a']);
  assert.ok(st.data['annen-app']);
});

test('set: er kvoten full av andres data, svelges feilen og ingenting annet slettes', function () {
  var st = fullStorage({ max: 2 });
  var c = cacheMod.createCache({ storage: st, now: fakeClock().now });
  st.setItem('a', '1'); st.setItem('b', '2');
  assert.doesNotThrow(function () { c.set('ny', 1); });
  assert.deepStrictEqual(Object.keys(st.data).sort(), ['a', 'b']);
});

test('fetchTable: stale markerer offline bare ved nettfeil, ikke ved HTTP-feil', async function () {
  var mode = 'ok';
  var t = setup(function () {
    if (mode === 'ok') { return Promise.resolve(okResponse(JSON_FIXTURE)); }
    return mode === 'net' ? Promise.reject(new TypeError('nett')) : Promise.resolve(statusResponse(503));
  });
  await ssb.fetchTable('http://u/1', t.deps);
  t.clock.advance(120000);
  mode = 'net';
  var r1 = await ssb.fetchTable('http://u/1', t.deps);
  assert.strictEqual(r1.offline, true);
  assert.strictEqual(ssb.staleLabel(r1), ' (lagret kopi, offline)');
  mode = 'http';
  var r2 = await ssb.fetchTable('http://u/1', t.deps);
  assert.strictEqual(r2.offline, false);
  assert.strictEqual(ssb.staleLabel(r2), ' (lagret kopi)');
  assert.strictEqual(ssb.staleLabel({ stale: false }), '');
});
