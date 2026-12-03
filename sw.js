// SSB-statistikk: appskallet lagres ved første besøk, så appen åpnes uten nett.
// Data fra SSB (data.ssb.no) håndteres IKKE her: appens egen cache (js/cache.js) tar seg av det.
// Når filer endres: øk tallet i CACHE og «Versjon N» i index.html sammen.
var CACHE = "ssbstat-v2";
var PRECACHE = [
  "./",
  "index.html",
  "personvern.html",
  "support.html",
  "manifest.webmanifest",
  "icon-180.png",
  "icon-512.png",
  "lib/echarts.min.js",
  "js/format.js",
  "js/ssb.js",
  "js/cache.js",
  "js/templates.js",
  "js/charts.js",
  "js/regions.js",
  "js/export.js"
];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(PRECACHE); })
    .then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf("ssbstat-") === 0 && k !== CACHE; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

// Søsterapper på samme opphav sletter «alle cacher utenom sine egne» når de aktiveres, så vår cache kan bli borte.
// Appen leger seg selv: manglende appfiler fylles på ved bruk, og ved navigasjon (online) bygges cachen opp igjen.
function fyllPaaNytt() {
  return caches.keys().then(function (keys) {
    if (keys.indexOf(CACHE) < 0) {
      return caches.open(CACHE).then(function (c) { return c.addAll(PRECACHE); });
    }
    return caches.open(CACHE).then(function (c) {
      return Promise.all(PRECACHE.map(function (u) {
        return c.match(u).then(function (r) { return r ? null : u; });
      })).then(function (mangler) {
        mangler = mangler.filter(function (u) { return u; });
        return mangler.length ? c.addAll(mangler) : null;
      });
    });
  });
}

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") { return; }
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) { return; } // data.ssb.no m.fl. går rett til nettet
  var scope = self.registration && self.registration.scope;
  var iScope = !scope || req.url.indexOf(scope) === 0;
  // slår bare opp i appens egen cache, aldri i andre apper på samme opphav
  function lagret(r) {
    return caches.open(CACHE).then(function (c) { return c.match(r, { ignoreSearch: true }); });
  }
  if (req.mode === "navigate") {
    // nettverk først, lagret kopi hvis nettet svikter
    var net = fetch(req);
    e.respondWith(net.then(function (res) {
      if (res && res.ok && res.status === 200) {
        var kopi = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, kopi); });
      }
      return res;
    }).catch(function () {
      return lagret(req).then(function (r) { return r || lagret("index.html"); });
    }));
    // online og vellykket: sørg for at cachen er hel (kan ha blitt slettet av en søsterapp)
    e.waitUntil(net.then(function (res) {
      return res && res.ok ? fyllPaaNytt() : null;
    }).catch(function () {}));
    return;
  }
  // appfiler: lagret kopi først; ved bom hentes filen og lagres (bare vellykkede svar, bare i appens omfang)
  e.respondWith(lagret(req).then(function (r) {
    if (r) { return r; }
    return fetch(req).then(function (res) {
      if (iScope && res && res.ok && res.status === 200) {
        var kopi = res.clone();
        caches.open(CACHE).then(function (c) { return c.put(req, kopi); }).catch(function () {});
      }
      return res;
    });
  }));
});
