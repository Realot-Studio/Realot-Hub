/**
 * editor/export/GameServiceWorker.js
 *
 * The offline cache shipped with HTML5 and PWA exports. The first visit
 * downloads the game and stores every file; later launches are served from
 * that cache, so they start faster and work offline.
 *
 * EDITOR-ONLY FILE (the generated sw.js ships inside the game).
 */

// Serialised into sw.js with toString(), so it must not use anything from this
// module: everything it needs is passed in.
function gameWorker(CACHE_NAME, CACHE_PREFIX, FILES) {
  function isRequired(file) { return file.indexOf("./assets/") !== 0; }

  // "no-cache" revalidates against the server, so a re-exported game never
  // gets old bytes from the browser's HTTP cache, and unchanged files cost a
  // tiny 304 instead of a second download.
  function store(cache, file) {
    return fetch(new Request(file, { cache: "no-cache" })).then(function (res) {
      if (!res.ok) throw new Error(file + " -> HTTP " + res.status);
      if (!res.redirected) return cache.put(file, res);
      return res.blob().then(function (body) {
        return cache.put(file, new Response(body, { status: res.status, headers: res.headers }));
      });
    });
  }

  self.addEventListener("install", function (event) {
    event.waitUntil(caches.open(CACHE_NAME).then(function (cache) {
      var queue = FILES.slice();
      function next() {
        var file = queue.shift();
        if (!file) return Promise.resolve();
        return store(cache, file).catch(function (err) {
          // Code and scenes must all be there; one bad asset must not throw
          // away the rest of the cache (it is retried when the game asks).
          if (isRequired(file)) throw err;
          console.warn("[game] not cached:", err.message);
        }).then(next);
      }
      var workers = [];
      for (var i = 0; i < 6; i++) workers.push(next());
      return Promise.all(workers);
    }).then(function () { return self.skipWaiting(); }));
  });

  self.addEventListener("activate", function (event) {
    event.waitUntil(caches.keys().then(function (names) {
      return Promise.all(names.filter(function (n) {
        return n.indexOf(CACHE_PREFIX) === 0 && n !== CACHE_NAME;
      }).map(function (n) { return caches.delete(n); }));
    }).then(function () { return self.clients.claim(); }));
  });

  // <audio> elements ask for byte ranges; answering with a whole 200 response
  // breaks playback/seeking in some browsers.
  function slice(res, range) {
    var m = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!m || (!m[1] && !m[2])) return res;
    return res.arrayBuffer().then(function (buf) {
      var size = buf.byteLength;
      var start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
      var end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
      if (start >= size || start > end) {
        return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + size } });
      }
      return new Response(buf.slice(start, end + 1), {
        status: 206,
        headers: {
          "Content-Type": res.headers.get("Content-Type") || "application/octet-stream",
          "Content-Range": "bytes " + start + "-" + end + "/" + size,
          "Content-Length": String(end - start + 1),
          "Accept-Ranges": "bytes",
        },
      });
    });
  }

  self.addEventListener("fetch", function (event) {
    var request = event.request;
    if (request.method !== "GET") return;
    var url = new URL(request.url);
    if (url.href.indexOf(self.registration.scope) !== 0) return;
    // ".../game/" and ".../game/index.html" are the same page.
    if (url.pathname.charAt(url.pathname.length - 1) === "/") url.pathname += "index.html";
    url.search = "";
    event.respondWith(caches.open(CACHE_NAME).then(function (cache) {
      return cache.match(url.href, { ignoreVary: true }).then(function (cached) {
        if (!cached) return fetch(request);
        var range = request.headers.get("range");
        return range ? slice(cached, range) : cached;
      });
    }));
  });
}

/**
 * @param {string[]} files every file to precache, "./relative/path"
 * @param {string} cacheName unique per export, ends in -v<stamp>
 * @returns {string} contents of sw.js
 */
export function buildServiceWorker(files, cacheName) {
  // Several games can share one origin (and CacheStorage is per origin), so a
  // worker only ever deletes caches carrying its own game's prefix.
  const cachePrefix = cacheName.replace(/-v[^-]+$/, "-v");
  return "(" + gameWorker.toString() + ")(" +
    [cacheName, cachePrefix, files].map((v) => JSON.stringify(v)).join(", ") + ");\n";
}
