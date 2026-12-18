// Service Worker: macht die Seite installierbar und offline nutzbar.
//
// Strategien:
//   - Seiten, CSS, JS (eigene Dateien):  erst Netz, bei Offline aus dem Speicher
//   - Rezeptdaten von Supabase:           erst Netz, bei Offline aus dem Speicher
//   - Fotos aus dem Supabase-Speicher:    erst Speicher (Dateinamen ändern sich nie)
//
// Nach Änderungen an DIESER Datei die Versionsnummer erhöhen.

const VERSION = "v2";
const SHELL_CACHE = `shell-${VERSION}`;
const DATA_CACHE = `data-${VERSION}`;
const IMAGE_CACHE = `images-${VERSION}`;
const MAX_IMAGES = 300;
const MAX_DATA_ENTRIES = 300;
const NETWORK_TIMEOUT_MS = 4000;

const SHELL_FILES = [
    "./",
    "index.html",
    "recipe.html",
    "import.html",
    "login.html",
    "css/style.css",
    "css/import.css",
    "js/config.js",
    "js/app.js",
    "js/index.js",
    "js/recipe.js",
    "js/import.js",
    "js/login.js",
    "js/validate.js",
    "js/ingredient-parser.js",
    "js/dataset-import.js",
    "manifest.webmanifest",
    "icon.svg",
    "icons/icon-192.png",
    "icons/icon-512.png",
    "icons/apple-touch-icon.png",
    "import-format/KI-Prompt.md",
    "import-format/rezept-import.schema.json",
    "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js"
];


// ---------- Installation & Aufräumen ----------

self.addEventListener("install", event => {
    event.waitUntil(
        caches.open(SHELL_CACHE)
            .then(cache => cache.addAll(SHELL_FILES))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener("activate", event => {
    const keep = [SHELL_CACHE, DATA_CACHE, IMAGE_CACHE];
    event.waitUntil(
        caches.keys()
            .then(keys => Promise.all(keys.filter(k => !keep.includes(k)).map(k => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});


// ---------- Strategien ----------

function timeout(ms) {
    return new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms));
}

async function networkFirst(request, cacheName, { ignoreSearch = false, maxEntries = 0 } = {}) {
    const cache = await caches.open(cacheName);
    const network = fetch(request).then(response => {
        if (response.ok) {
            cache.put(request, response.clone())
                .then(() => { if (maxEntries) return trimCache(cacheName, maxEntries); })
                .catch(() => {});
        }
        return response;
    });
    network.catch(() => {});

    try {
        return await Promise.race([network, timeout(NETWORK_TIMEOUT_MS)]);
    } catch {
        // offline oder langsam: gespeicherte Version nehmen, sonst weiter aufs Netz warten
        const cached = await cache.match(request, { ignoreSearch, ignoreVary: true })
            || await caches.match(request, { ignoreSearch, ignoreVary: true });
        return cached || network;
    }
}

async function cacheFirst(request, cacheName) {
    const cache = await caches.open(cacheName);
    const cached = await cache.match(request, { ignoreVary: true });
    if (cached) return cached;

    const response = await fetch(request);
    if (response.ok) {
        await cache.put(request, response.clone());
        trimCache(cacheName, MAX_IMAGES);
    }
    return response;
}

async function trimCache(cacheName, maxEntries) {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    for (let i = 0; i < keys.length - maxEntries; i++) {
        await cache.delete(keys[i]);
    }
}


// ---------- Anfragen verteilen ----------

self.addEventListener("fetch", event => {
    const { request } = event;
    if (request.method !== "GET") return;

    const url = new URL(request.url);

    // Eigene Seiten und Dateien
    if (url.origin === self.location.origin) {
        // recipe.html?id=… offline auch ohne exakt diese Adresse im Speicher öffnen
        const isPage = request.mode === "navigate";
        event.respondWith(networkFirst(request, SHELL_CACHE, { ignoreSearch: isPage }));
        return;
    }

    // Supabase
    if (url.hostname.endsWith(".supabase.co")) {
        if (url.pathname.startsWith("/storage/v1/object/public/")) {
            event.respondWith(cacheFirst(request, IMAGE_CACHE));
        } else if (url.pathname.startsWith("/rest/v1/")) {
            // Tabellen und RPC-Aufrufe (search_recipes, recipe_categories …)
            event.respondWith(networkFirst(request, DATA_CACHE, { maxEntries: MAX_DATA_ENTRIES }));
        }
        // Login (/auth/v1/), Edge Functions und alles andere: nie zwischenspeichern
        return;
    }

    // Fremde Fotos (z. B. images.pexels.com) werden bewusst nicht gespeichert

    // Supabase-Bibliothek vom CDN
    if (url.hostname === "cdn.jsdelivr.net") {
        event.respondWith(cacheFirst(request, SHELL_CACHE));
    }
});
