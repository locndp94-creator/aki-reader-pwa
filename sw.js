/* AKI Reader V54.6-PLATINUM Cloud PWA Service Worker */
const SHELL_CACHE = "aki-pwa-shell-v54-6-platinum-25d";
const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./styles.css",
  "./build_info.json",
  "./fonts/v41_fonts.css",
  "./fonts/literata-400-normal-vietnamese.woff2",
  "./fonts/literata-400-normal-latin.woff2",
  "./fonts/literata-700-normal-vietnamese.woff2",
  "./fonts/be-vietnam-pro-400-normal-vietnamese.woff2",
  "./fonts/be-vietnam-pro-400-normal-latin.woff2",
  "./fonts/be-vietnam-pro-600-normal-vietnamese.woff2",
  "./fonts/be-vietnam-pro-700-normal-vietnamese.woff2",
  "./vendor/fflate.umd.js",
  "./v40_webgl_depth.js",
  "./v54_cinema_sub3.js",
  "./zip_reader.js",
  "./app.js",
  "./v54_player_features.js",
  "./v54_auth_migration.js",
  "./v545_sync_cursor_sleep.js",
  "./v46_pwa.js",
  "./v47_pwa.js",
  "./v48_studio_parity.js",
  "./v48_remote_pwa.js",
  "./v48_codex_studio_pwa.js",
  "./v484_realtime_sync_ui.js",
  "./v50_pwa.js",
  "./styles_catalog_50.json",
  "./dict_compact.json",
  "./ambient/rain.m4a",
  "./ambient/wind.m4a",
  "./ambient/fire.m4a",
  "./ambient/guqin.m4a",
  "./pwa_config.json",
  "./manifest.webmanifest",
  "./icon.svg",
  "./icon-192.png",
  "./icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith("aki-pwa-shell-") && k !== SHELL_CACHE)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/drive/v3/") || url.pathname.startsWith("/upload/")) return;

  if (url.pathname.endsWith("/pwa_config.json") || url.pathname.endsWith("/build_info.json")) {
    event.respondWith(
      fetch(req).then((resp) => {
        if (resp && resp.status === 200) {
          const copy = resp.clone();
          caches.open(SHELL_CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return resp;
      }).catch(() => caches.match(req))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((resp) => {
        if (resp && resp.status === 200 && resp.type === "basic") {
          const copy = resp.clone();
          caches.open(SHELL_CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return resp;
      }).catch(() => caches.match("./index.html"));
    })
  );
});
