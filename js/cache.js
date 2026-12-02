(function (root, f) {
  if (typeof module === 'object' && module.exports) { module.exports = f(); }
  else { (root.SSBStat = root.SSBStat || {}).cache = f(); }
})(this, function () {
  'use strict';

  function createCache(deps) {
    var storage = deps.storage;
    var now = deps.now || function () { return Date.now(); };

    function get(key) {
      try {
        var raw = storage.getItem(key);
        if (raw === null || raw === undefined) { return null; }
        var o = JSON.parse(raw);
        if (!o || typeof o.savedAt !== 'number') { return null; }
        return { value: o.value, savedAt: o.savedAt };
      } catch (e) {
        return null;
      }
    }

    function set(key, value) {
      try {
        storage.setItem(key, JSON.stringify({ savedAt: now(), value: value }));
      } catch (e) {
        // QuotaExceededError eller annen lagringsfeil: fortsett uten cache
      }
    }

    return { get: get, set: set };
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

  return { createCache: createCache, createLimiter: createLimiter };
});
