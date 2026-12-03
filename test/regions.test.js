'use strict';
var test = require('node:test');
var assert = require('node:assert');
var regions = require('../js/regions.js');
var cacheMod = require('../js/cache.js');
var fixture = require('./fixtures/klass-changes.json');

var kommuneChanges = regions.parseChanges(fixture.kommune);
var fylkeChanges = regions.parseChanges(fixture.fylke);

function codes(list, code) {
  return list.filter(function (c) { return c.code === code; });
}

test('parseChanges: sammenslaing gir sammenslått for gamle og nye koder', function () {
  assert.deepStrictEqual(codes(kommuneChanges, '1141'), [{ code: '1141', year: 2020, kind: 'sammenslått' }]);
  assert.deepStrictEqual(codes(kommuneChanges, '1103'), [{ code: '1103', year: 2020, kind: 'sammenslått' }]);
});

test('parseChanges: rene navneendringer ignoreres', function () {
  assert.deepStrictEqual(codes(kommuneChanges, '0301'), []);
  assert.ok(!codes(kommuneChanges, '1942').some(function (c) { return c.year === 2019; }));
  assert.ok(!codes(kommuneChanges, '5001').some(function (c) { return c.year === 2023; }));
});

test('boundaryWarning: rent nytt nummer sier at gamle tall ligger under det gamle nummeret', function () {
  var ch = [{ code: '3101', year: 2024, kind: 'nytt nummer' }];
  assert.strictEqual(regions.boundaryWarning('3101', 2019, 2025, ch),
    'Obs: Kommunen fikk nytt kommunenummer i 2024 – eldre tall finnes under det gamle nummeret og kan mangle.');
  var fy = [{ code: '30', year: 2020, kind: 'nytt nummer' }];
  assert.ok(/^Obs: Fylket fikk nytt fylkesnummer i 2020 /.test(regions.boundaryWarning('30', 2019, 2021, fy)));
  var mix = [{ code: '3101', year: 2020, kind: 'sammenslått' }, { code: '3101', year: 2024, kind: 'nytt nummer' }];
  assert.ok(/ikke direkte sammenlignbare/.test(regions.boundaryWarning('3101', 2019, 2025, mix)));
});

test('parseChanges: deling og nytt nummer', function () {
  assert.deepStrictEqual(codes(kommuneChanges, '1507'), [
    { code: '1507', year: 2020, kind: 'sammenslått' }, { code: '1507', year: 2024, kind: 'delt' }]);
  assert.deepStrictEqual(codes(kommuneChanges, '1508'), [{ code: '1508', year: 2024, kind: 'delt' }]);
  assert.ok(codes(kommuneChanges, '3001').some(function (c) { return c.year === 2024 && c.kind === 'nytt nummer'; }));
  assert.deepStrictEqual(codes(kommuneChanges, '3101'), [{ code: '3101', year: 2024, kind: 'nytt nummer' }]);
});

test('boundaryWarning: berørt kommune i perioden gir advarsel', function () {
  var w = regions.boundaryWarning('1141', 2019, 2023, kommuneChanges);
  assert.strictEqual(w, 'Obs: Kommunen ble slått sammen i 2020 – tall før og etter er ikke direkte sammenlignbare.');
  assert.strictEqual(regions.boundaryWarning('1103', 2019, 2023, kommuneChanges) !== null, true);
});

test('boundaryWarning: uberørt kommune gir null', function () {
  assert.strictEqual(regions.boundaryWarning('0301', 2015, 2025, kommuneChanges), null);
  assert.strictEqual(regions.boundaryWarning('1942', 2015, 2019, kommuneChanges), null); // kun navneendring 2019
});

test('boundaryWarning: periode som slutter før endringen gir null', function () {
  assert.strictEqual(regions.boundaryWarning('1141', 2015, 2019, kommuneChanges), null);
});

test('boundaryWarning: periode som starter i endringsåret eller etter gir null', function () {
  assert.strictEqual(regions.boundaryWarning('1141', 2020, 2023, kommuneChanges), null);
  assert.strictEqual(regions.boundaryWarning('1141', 2021, 2023, kommuneChanges), null);
});

test('boundaryWarning: fylkesdelingen 2024 gir advarsel for berørte fylkeskoder', function () {
  ['30', '31', '32', '33', '38', '39', '40', '54', '55', '56'].forEach(function (c) {
    var w = regions.boundaryWarning(c, 2021, 2025, fylkeChanges);
    assert.ok(w && /^Obs: Fylket /.test(w), 'fylke ' + c);
    assert.ok(w.indexOf('2024') >= 0, 'fylke ' + c);
  });
  assert.strictEqual(regions.boundaryWarning('30', 2021, 2025, fylkeChanges),
    'Obs: Fylket ble delt i 2024 – tall før og etter er ikke direkte sammenlignbare.');
});

test('boundaryWarning: fylkessammenslåing 2020 og deling 2024 i samme periode', function () {
  var w = regions.boundaryWarning('38', 2019, 2025, fylkeChanges);
  assert.strictEqual(w, 'Obs: Fylket ble slått sammen i 2020 og delt i 2024 – tall før og etter er ikke direkte sammenlignbare.');
});

test('boundaryWarning: uberørte fylker (Oslo, Rogaland) og Hele landet gir null', function () {
  assert.strictEqual(regions.boundaryWarning('03', 2015, 2025, fylkeChanges), null);
  assert.strictEqual(regions.boundaryWarning('11', 2015, 2025, fylkeChanges), null);
  assert.strictEqual(regions.boundaryWarning('0', 2015, 2025, fylkeChanges), null);
});

test('boundaryWarning: kommune- og fylkeskode med samme tall blandes ikke', function () {
  // fylkeskode 30 finnes ikke i kommunelisten, og kommunekoder (4 siffer) ikke i fylkeslisten
  assert.strictEqual(regions.boundaryWarning('30', 2019, 2025, kommuneChanges), null);
  assert.strictEqual(regions.boundaryWarning('1141', 2019, 2025, fylkeChanges), null);
});

test('boundaryWarning: robust mot manglende data og K-prefiks', function () {
  assert.strictEqual(regions.boundaryWarning('1141', 2019, 2023, null), null);
  assert.strictEqual(regions.boundaryWarning('1141', 2019, 2023, []), null);
  assert.strictEqual(regions.boundaryWarning(null, 2019, 2023, kommuneChanges), null);
  assert.strictEqual(regions.boundaryWarning('1141', NaN, 2023, kommuneChanges), null);
  assert.ok(regions.boundaryWarning('K-1141', 2019, 2023, kommuneChanges));
});

test('regionKind: bestemmes av kodelengde', function () {
  assert.strictEqual(regions.regionKind('0301'), 'kommune');
  assert.strictEqual(regions.regionKind('03'), 'fylke');
  assert.strictEqual(regions.regionKind('0'), null);
  assert.strictEqual(regions.regionKind('030101'), null);
  assert.strictEqual(regions.regionKind('K-0301'), 'kommune');
});

test('regionOptions: sortert alfabetisk med norsk rekkefølge (æ, ø, å sist)', function () {
  var opts = regions.regionOptions({
    codes: ['5001', '0301', '1103', '1507', '1804', '1120', '4601'],
    labels: ['Trondheim', 'Oslo', 'Stavanger', 'Ålesund', 'Bodø', 'Klepp', 'Ørsta']
  });
  var labels = opts.map(function (o) { return o.label; });
  assert.deepStrictEqual(labels, ['Bodø', 'Klepp', 'Oslo', 'Stavanger', 'Trondheim', 'Ørsta', 'Ålesund']);
  assert.deepStrictEqual(opts[0], { code: '1804', label: 'Bodø' });
});

test('regionOptions: deterministisk og stabil ved lik etikett', function () {
  var opts = regions.regionOptions({ codes: ['b', 'a'], labels: ['Lik', 'Lik'] });
  assert.deepStrictEqual(opts.map(function (o) { return o.code; }), ['a', 'b']);
  assert.deepStrictEqual(regions.regionOptions({ codes: [], labels: [] }), []);
  assert.deepStrictEqual(regions.regionOptions(null), []);
});

function memStorage() {
  var m = {};
  return {
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; },
    setItem: function (k, v) { m[k] = v; }
  };
}

test('fetchChanges: henter fra KLASS (131 kommune, 104 fylke) og bruker cache i 30 dager', function () {
  var urls = [];
  var t = 1000;
  var cache = cacheMod.createCache({ storage: memStorage(), now: function () { return t; } });
  var deps = {
    cache: cache,
    now: function () { return t; },
    fetch: function (u) {
      urls.push(u);
      return Promise.resolve({ ok: true, json: function () { return Promise.resolve(fixture.kommune); } });
    }
  };
  return regions.fetchChanges('kommune', deps).then(function (a) {
    assert.strictEqual(urls.length, 1);
    assert.ok(/classifications\/131\/changes\?/.test(urls[0]), urls[0]);
    assert.ok(codes(a, '1141').length === 1);
    return regions.fetchChanges('kommune', deps);
  }).then(function (b) {
    assert.strictEqual(urls.length, 1, 'andre kall skal komme fra cache');
    assert.ok(codes(b, '1141').length === 1);
    t += 31 * 24 * 3600 * 1000;
    return regions.fetchChanges('kommune', deps);
  }).then(function () {
    assert.strictEqual(urls.length, 2, 'etter 30 dager hentes på nytt');
    return regions.fetchChanges('fylke', deps);
  }).then(function () {
    assert.strictEqual(urls.length, 3);
    assert.ok(/classifications\/104\/changes\?/.test(urls[2]), urls[2]);
  });
});

test('fetchChanges: feil gir avvist løfte (kalleren håndterer), eller utløpt cache ved feil', function () {
  var t = 0;
  var cache = cacheMod.createCache({ storage: memStorage(), now: function () { return t; } });
  var ok = true;
  var deps = {
    cache: cache,
    now: function () { return t; },
    fetch: function () {
      if (!ok) { return Promise.resolve({ ok: false, status: 500 }); }
      return Promise.resolve({ ok: true, json: function () { return Promise.resolve(fixture.fylke); } });
    }
  };
  return regions.fetchChanges('fylke', deps).then(function () {
    t += 40 * 24 * 3600 * 1000;
    ok = false;
    return regions.fetchChanges('fylke', deps);
  }).then(function (stale) {
    assert.ok(codes(stale, '30').length > 0, 'utløpt cache brukes ved feil');
    var empty = cacheMod.createCache({ storage: memStorage() });
    return regions.fetchChanges('fylke', { cache: empty, fetch: deps.fetch }).then(
      function () { assert.fail('skal avvise'); },
      function (e) { assert.ok(e instanceof Error); }
    );
  });
});

test('fetchChanges: ukjent klassifisering avvises', function () {
  return regions.fetchChanges('bydel', { fetch: function () { throw new Error('ikke kall'); } }).then(
    function () { assert.fail('skal avvise'); },
    function (e) { assert.ok(e instanceof Error); }
  );
});
