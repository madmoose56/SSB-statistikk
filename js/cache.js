(function (root, f) {
  if (typeof module === 'object' && module.exports) { module.exports = f(); }
  else { (root.SSBStat = root.SSBStat || {}).cache = f(); }
})(this, function () {
  'use strict';

  // Alle nøkler appen skriver får dette prefikset (satt sentralt her, så kallestedene bruker rå nøkler).
  // Opprydding rører bare nøkler med prefikset (og gamle uprefikset SSB-/KLASS-nøkler fra før v2, se isLegacy).
  var PREFIX = 'ssbstat:';
  var MAX_AGE_MS = 30 * 24 * 3600 * 1000;
  var LEGACY_SSB = 'https://data.ssb.no/api/pxwebapi/v2/';
  var LEGACY_KLASS = 'klass:changes:';

  // Gamle nøkler uten prefiks, fra før v2: bare nøkler som er nøyaktig SSB-data-URL-er eller KLASS-endringer,
  // og som derfor bare kan stamme fra denne appen. Alt annet (andre apper på samme opphav) røres aldri.
  function isLegacy(k) {
    return k.indexOf(LEGACY_SSB) === 0 || k.indexOf(LEGACY_KLASS) === 0;
  }

  function createCache(deps) {
    var storage = deps.storage;
    var now = deps.now || function () { return Date.now(); };

    function get(key) {
      try {
        var raw = storage.getItem(PREFIX + key);
        if (raw === null || raw === undefined) { return null; }
        var o = JSON.parse(raw);
        if (!o || typeof o.savedAt !== 'number') { return null; }
        return { value: o.value, savedAt: o.savedAt };
      } catch (e) {
        return null;
      }
    }

    // Egne oppføringer: [{ key (full nøkkel), savedAt }]. savedAt er -1 når oppføringen ikke kan leses.
    function ownEntries() {
      var out = [], i, k, n;
      if (typeof storage.key !== 'function' || typeof storage.length !== 'number') { return null; }
      var keys = [];
      for (i = 0; i < storage.length; i++) { k = storage.key(i); if (k !== null && k !== undefined) { keys.push(k); } }
      for (i = 0; i < keys.length; i++) {
        k = keys[i];
        if (k.indexOf(PREFIX) === 0) {
          n = -1;
          try { var o = JSON.parse(storage.getItem(k)); if (o && typeof o.savedAt === 'number') { n = o.savedAt; } } catch (e) { n = -1; }
          out.push({ key: k, savedAt: n, legacy: false });
        } else if (isLegacy(k)) {
          out.push({ key: k, savedAt: -1, legacy: true });
        }
      }
      return out;
    }

    function remove(k) {
      try { if (typeof storage.removeItem === 'function') { storage.removeItem(k); } } catch (e) { /* ignorer */ }
    }

    // Sletter egne oppføringer eldre enn maxAgeMs (standard 30 dager), uleselige og gamle uprefiksede
    // SSB-/KLASS-nøkler. Aldri andre nøkler, aldri clear().
    function prune(maxAgeMs) {
      var limit = typeof maxAgeMs === 'number' ? maxAgeMs : MAX_AGE_MS;
      var list = ownEntries(), removed = 0;
      if (!list) { return 0; }
      var t = now();
      list.forEach(function (e) {
        if (e.legacy || e.savedAt < 0 || t - e.savedAt > limit) { remove(e.key); removed++; }
      });
      return removed;
    }

    // Sletter de eldste egne oppføringene, én om gangen, til forsøket lykkes.
    function writeWithEviction(fullKey, text) {
      var list = ownEntries();
      if (!list) { return; }
      list = list.filter(function (e) { return e.key !== fullKey; });
      list.sort(function (a, b) { return a.savedAt - b.savedAt; });
      for (var i = 0; i < list.length; i++) {
        remove(list[i].key);
        try { storage.setItem(fullKey, text); return; } catch (e) { /* prøv videre */ }
      }
    }

    function set(key, value) {
      var fullKey = PREFIX + key, text;
      try {
        text = JSON.stringify({ savedAt: now(), value: value });
        storage.setItem(fullKey, text);
        return;
      } catch (e) {
        // lagringsfeil (typisk kvote): rydd bort egne gamle oppføringer og prøv igjen
      }
      try {
        if (text === undefined) { return; }
        prune();
        storage.setItem(fullKey, text);
      } catch (e2) {
        try { writeWithEviction(fullKey, text); } catch (e3) { /* fortsett uten cache */ }
      }
    }

    return { get: get, set: set, prune: prune };
  }

  function createLimiter(opts) {
    var max = opts.max;
    var windowMs = opts.windowMs;
    var now = opts.now || function () { return Date.now(); };
    var sleep = opts.sleep || function (ms) {
      return new Promise(function (resolve) { setTimeout(resolve, ms); });
    };
    var stamps = [];

    function acquire() {
      var t = now();
      while (stamps.length && stamps[0] <= t - windowMs) { stamps.shift(); }
      if (stamps.length < max) {
        stamps.push(t);
        return Promise.resolve();
      }
      var wait = stamps[0] + windowMs - t;
      return sleep(wait > 0 ? wait : 0).then(acquire);
    }

    return { acquire: acquire };
  }

  return { createCache: createCache, createLimiter: createLimiter, PREFIX: PREFIX };
});
