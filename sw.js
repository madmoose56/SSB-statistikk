// SSB-statistikk: appskallet lagres ved første besøk, så appen åpnes uten nett.
// Data fra SSB (data.ssb.no) håndteres IKKE her: appens egen cache (js/cache.js) tar seg av det.
// Når filer endres: øk tallet i CACHE og «Versjon N» i index.html sammen.
var CACHE = "ssbstat-v1";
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

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") { return; }
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) { return; } // data.ssb.no m.fl. går rett til nettet
  // slår bare opp i appens egen cache, aldri i andre apper på samme opphav
  function lagret(r) {
    return caches.open(CACHE).then(function (c) { return c.match(r, { ignoreSearch: true }); });
  }
  if (req.mode === "navigate") {
    // nettverk først, lagret kopi hvis nettet svikter
    e.respondWith(fetch(req).then(function (res) {
      if (res && res.ok && res.status === 200) {
        var kopi = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, kopi); });
      }
      return res;
    }).catch(function () {
      return lagret(req).then(function (r) { return r || lagret("index.html"); });
    }));
    return;
  }
  // appfiler: lagret kopi først
  e.respondWith(lagret(req).then(function (r) { return r || fetch(req); }));
});
