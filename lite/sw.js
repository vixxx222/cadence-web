// Cadence Lite service worker — installable + openable offline.
// Network-FIRST for the page so a deploy is never stuck behind a cached copy;
// cache is the offline fallback. Supabase is never cached (always live).
const CACHE = "cadence-lite-v10";
const SHELL = [
  "./", "./index.html", "./brain.js?v=10", "./manifest.webmanifest",
  "./icon-192.png", "./icon-512.png",
  "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"
];

self.addEventListener("install", (e) => {
  // all or nothing: if the shell cannot be fetched whole, this install fails and the old worker and its cache stay
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      // only this app's old caches: Cadence, Lite, Limitless and soundlab share one origin
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("cadence-lite-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  let url;
  try { url = new URL(req.url); } catch (_) { return; }
  if (url.hostname.endsWith("supabase.co")) return;          // always live

  const accept = req.headers.get("accept") || "";
  const isHTML = req.mode === "navigate" || accept.indexOf("text/html") >= 0;

  if (isHTML) {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (!res || !res.ok) {                    // a 404 or 503 from the host must never replace the offline copy
            return caches.match("./index.html").then((r) => r || res);
          }
          if ((res.headers.get("content-type") || "").indexOf("text/html") >= 0) {   // not a manifest or icon opened directly
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put("./index.html", copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match("./index.html").then((r) => r || caches.match(req)))
    );
    return;
  }

  if (req.method === "GET") {
    e.respondWith(
      caches.match(req).then((cached) =>
        cached ||
        fetch(req).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        }).catch(() => cached)
      )
    );
  }
});
