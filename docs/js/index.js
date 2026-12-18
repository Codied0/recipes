// Übersicht: Bereiche (Meine Rezepte / Sammlungen / Favoriten), Suche auf dem Server,
// Kategorien und seitenweises Nachladen beim Scrollen

const PAGE_SIZE = 48;

const CATEGORY_ORDER = ["Frühstück", "Vorspeise", "Hauptgericht", "Beilage", "Salat", "Suppe",
    "Dessert", "Gebäck", "Snack", "Getränk", "Sonstiges"];

const recipeList = document.getElementById("recipeList");
const searchInput = document.getElementById("search");
const chipContainer = document.getElementById("categoryChips");
const scopeTabs = document.getElementById("scopeTabs");
const recipeCount = document.getElementById("recipeCount");
const emptyState = document.getElementById("emptyState");
const emptyMessage = document.getElementById("emptyMessage");
const emptyImportLink = document.getElementById("emptyImportLink");
const loadMore = document.getElementById("loadMore");
const loadingIndicator = document.getElementById("loadingIndicator");
const retryButton = document.getElementById("retryButton");

const state = {
    scope: "mine",          // "mine" | "collection" | "favorites"
    collection: null,       // ID der Sammlung bei scope "collection"
    category: null,
    query: "",
    collections: [],
    categories: [],
    recipes: [],
    total: 0,
    done: false,
    loading: false,
    requestId: 0,
    categoryRequestId: 0
};


// ---------- Bereiche (Tabs) ----------

function scopeKey(scope = state.scope, collection = state.collection) {
    if (scope === "collection") return `c:${collection}`;
    return scope;
}

function scopeHash() {
    if (state.scope === "favorites") return "#favoriten";
    if (state.scope === "collection") return `#sammlung-${encodeURIComponent(state.collection)}`;
    return "#meine";
}

function scopeFromHash(hash) {
    const value = decodeURIComponent((hash || "").replace(/^#/, ""));
    if (value === "favoriten" && currentUser.loggedIn) return { scope: "favorites", collection: null };
    const match = /^sammlung-(.+)$/.exec(value);
    if (match) {
        const found = state.collections.find(c => String(c.id) === match[1]);
        if (found) return { scope: "collection", collection: found.id };
    }
    // "#meine", "#installieren" und alles Unbekannte
    return { scope: "mine", collection: null };
}

function collectionName() {
    return state.collections.find(c => String(c.id) === String(state.collection))?.name || "Sammlung";
}

function renderTabs() {
    const tabs = [{ key: "mine", label: "Meine Rezepte" }];
    for (const c of state.collections) tabs.push({ key: `c:${c.id}`, label: c.name });
    if (currentUser.loggedIn) tabs.push({ key: "favorites", label: "♥ Favoriten" });

    if (tabs.length < 2) {
        scopeTabs.hidden = true;
        scopeTabs.innerHTML = "";
        return;
    }
    const active = scopeKey();
    scopeTabs.hidden = false;
    scopeTabs.innerHTML = tabs.map(t => `
        <button type="button" class="scopeTab${t.key === active ? " active" : ""}" data-scope="${escapeHtml(t.key)}"
            role="tab" aria-selected="${t.key === active}">${escapeHtml(t.label)}</button>
    `).join("");
    scopeTabs.querySelector(".scopeTab.active")?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function setScope(scope, collection, { updateHash = true } = {}) {
    const changed = scopeKey(scope, collection) !== scopeKey();
    state.scope = scope;
    state.collection = collection;
    if (updateHash) history.replaceState(null, "", scopeHash());
    if (!changed) return;
    state.category = null;
    renderTabs();
    loadCategories();
    reload();
}

scopeTabs.addEventListener("click", event => {
    const tab = event.target.closest(".scopeTab");
    if (!tab) return;
    const key = tab.dataset.scope;
    if (key === "mine") setScope("mine", null);
    else if (key === "favorites") setScope("favorites", null);
    else if (key.startsWith("c:")) {
        const found = state.collections.find(c => `c:${c.id}` === key);
        if (found) setScope("collection", found.id);
    }
});

// Links wie index.html#sammlung-3 (z. B. von der Import-Seite) auch ohne Neuladen
window.addEventListener("hashchange", () => {
    if (window.location.hash === "#installieren") return;
    const { scope, collection } = scopeFromHash(window.location.hash);
    setScope(scope, collection, { updateHash: false });
});


// ---------- Kategorien ----------

function sortCategories(list) {
    const unique = [...new Set(list)];
    const rank = c => {
        const i = CATEGORY_ORDER.indexOf(c);
        return i === -1 ? CATEGORY_ORDER.length : i;
    };
    return unique.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, "de"));
}

function renderChips() {
    const categories = state.categories;
    if (categories.length < 2) {
        chipContainer.hidden = true;
        chipContainer.innerHTML = "";
        return;
    }
    chipContainer.hidden = false;
    chipContainer.innerHTML = [null, ...categories].map(c => `
        <button type="button" class="chip${state.category === c ? " active" : ""}" data-category="${escapeHtml(c ?? "")}"
            role="tab" aria-selected="${state.category === c}">${escapeHtml(c ?? "Alle")}</button>
    `).join("");
}

async function loadCategories() {
    const requestId = ++state.categoryRequestId;
    state.categories = [];
    renderChips();
    try {
        const categories = await fetchCategories(state.scope, state.collection);
        if (requestId !== state.categoryRequestId) return;
        state.categories = sortCategories(categories);
    } catch {
        if (requestId !== state.categoryRequestId) return;
        state.categories = [];
    }
    renderChips();
}

chipContainer.addEventListener("click", event => {
    const chip = event.target.closest(".chip");
    if (!chip) return;
    const category = chip.dataset.category || null;
    if (category === state.category) return;
    state.category = category;
    renderChips();
    reload();
});


// ---------- Suche ----------

let searchTimer = null;
searchInput.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
        const query = searchInput.value.trim();
        if (query === state.query) return;
        state.query = query;
        reload();
    }, 300);
});

searchInput.addEventListener("keydown", event => {
    if (event.key !== "Enter") return;
    clearTimeout(searchTimer);
    const query = searchInput.value.trim();
    if (query !== state.query) {
        state.query = query;
        reload();
    }
    searchInput.blur();
});


// ---------- Liste ----------

function cardHtml(recipe) {
    const image = recipe.image
        ? imageTag(recipe.image, "", 'loading="lazy" decoding="async"')
        : `<div class="noImage">${escapeHtml((recipe.title || "?").charAt(0).toUpperCase())}</div>`;

    const totalTime = formatDuration((recipe.prepTimeMinutes || 0) + (recipe.cookTimeMinutes || 0));
    const meta = [totalTime, recipe.servings ? `${recipe.servings} Port.` : null].filter(Boolean);

    return `
        <li class="recipeCard">
            <a href="recipe.html?id=${encodeURIComponent(recipe.id)}">
                <div class="cardImage">${image}</div>
                <div class="cardBody">
                    ${recipe.category ? `<span class="cardCategory">${escapeHtml(recipe.category)}</span>` : ""}
                    <span class="cardTitle">${escapeHtml(recipe.title)}</span>
                    ${meta.length ? `<span class="cardMeta">${escapeHtml(meta.join(" · "))}</span>` : ""}
                </div>
            </a>
        </li>
    `;
}

function countText(n) {
    return n === 1 ? "1 Rezept" : `${n.toLocaleString("de-DE")} Rezepte`;
}

function renderStatus() {
    recipeCount.textContent = countText(state.total);

    if (state.recipes.length === 0) {
        const filtered = Boolean(state.query || state.category);
        if (filtered) {
            emptyMessage.textContent = "Keine passenden Rezepte gefunden.";
        } else if (state.scope === "favorites") {
            emptyMessage.textContent = "Noch keine Favoriten. Tippe auf ♡ bei einem Rezept.";
        } else if (state.scope === "collection") {
            emptyMessage.textContent = `Die Sammlung „${collectionName()}“ ist noch leer.`;
        } else {
            emptyMessage.textContent = "Noch keine Rezepte vorhanden.";
        }
        emptyImportLink.hidden = !(currentUser.admin && state.scope === "mine" && !filtered);
        emptyState.hidden = false;
    } else {
        emptyState.hidden = true;
    }
}

function setLoading(on) {
    state.loading = on;
    loadingIndicator.hidden = !on || state.recipes.length === 0;
    if (on) retryButton.hidden = true;
}

function reload() {
    state.requestId++;
    state.recipes = [];
    state.total = 0;
    state.done = false;
    state.loading = false;
    recipeList.innerHTML = "";
    emptyState.hidden = true;
    retryButton.hidden = true;
    recipeCount.textContent = "Lade Rezepte …";
    loadPage();
}

async function loadPage() {
    if (state.loading || state.done) return;
    const requestId = state.requestId;
    const isFirstPage = state.recipes.length === 0;
    setLoading(true);

    try {
        const result = await searchRecipes({
            scope: state.scope,
            collection: state.collection,
            category: state.category,
            query: state.query,
            limit: PAGE_SIZE,
            offset: state.recipes.length
        });
        if (requestId !== state.requestId) return;

        // doppelte Einträge vermeiden (falls sich die Daten zwischendurch geändert haben)
        const known = new Set(state.recipes.map(r => r.id));
        const fresh = result.recipes.filter(r => !known.has(r.id));

        state.recipes.push(...fresh);
        state.total = Math.max(result.total, state.recipes.length);
        state.done = result.recipes.length < PAGE_SIZE || state.recipes.length >= state.total;

        recipeList.insertAdjacentHTML("beforeend", fresh.map(cardHtml).join(""));
        renderStatus();

        if (isFirstPage && state.scope === "mine" && !state.query && !state.category) {
            prefetchForOffline(state.recipes);
        }
    } catch (error) {
        if (requestId !== state.requestId) return;
        if (isFirstPage) {
            recipeCount.textContent = error.message;
        } else {
            showToast(error.message, true);
        }
        retryButton.hidden = false;
    } finally {
        if (requestId === state.requestId) {
            setLoading(false);
            // Sentinel noch sichtbar (z. B. großer Bildschirm)? Dann gleich weiterladen
            if (!state.done && retryButton.hidden) recheckSentinel();
        }
    }
}

retryButton.addEventListener("click", () => {
    retryButton.hidden = true;
    if (state.recipes.length === 0) reload();
    else loadPage();
});


// ---------- Unendliches Scrollen ----------

let observer = null;

function recheckSentinel() {
    if (!observer) return;
    observer.unobserve(loadMore);
    observer.observe(loadMore);
}

if ("IntersectionObserver" in window) {
    observer = new IntersectionObserver(entries => {
        if (entries.some(e => e.isIntersecting) && state.recipes.length > 0) loadPage();
    }, { rootMargin: "600px 0px" });
    observer.observe(loadMore);
} else {
    // sehr alte Browser: beim Scrollen prüfen
    window.addEventListener("scroll", () => {
        const rect = loadMore.getBoundingClientRect();
        if (rect.top < window.innerHeight + 600 && state.recipes.length > 0) loadPage();
    }, { passive: true });
}


// ---------- Offline ----------

// Rezepte der ersten Seite (und Favoriten) im Hintergrund laden, damit sie offline verfügbar sind
// (höchstens alle 6 Stunden, nur wenn der Service Worker schon aktiv ist)
function prefetchForOffline(recipes) {
    if (!navigator.onLine || !navigator.serviceWorker?.controller) return;
    const key = "offlinePrefetchAt";
    if (Date.now() - Number(localStorage.getItem(key) || 0) < 6 * 60 * 60 * 1000) return;
    localStorage.setItem(key, String(Date.now()));

    const run = async () => {
        let list = [...recipes];
        if (currentUser.loggedIn) {
            try {
                const favorites = await searchRecipes({ scope: "favorites", limit: PAGE_SIZE });
                const known = new Set(list.map(r => r.id));
                list = list.concat(favorites.recipes.filter(r => !known.has(r.id)));
            } catch {
                // ohne Favoriten weitermachen
            }
        }
        for (const recipe of list) {
            try {
                await fetchRecipe(recipe.id);
                if (isOwnImage(recipe.image)) await fetch(recipe.image, { mode: "cors" });
            } catch {
                break;
            }
        }
    };
    (window.requestIdleCallback || setTimeout)(run);
}


// ---------- Start ----------

async function init() {
    await initAuth();

    if (!sb) {
        recipeCount.textContent = "Supabase ist noch nicht eingerichtet (docs/js/config.js).";
        return;
    }

    try {
        state.collections = await fetchCollections();
    } catch {
        state.collections = []; // z. B. offline oder Tabelle fehlt noch
    }

    const { scope, collection } = scopeFromHash(window.location.hash);
    state.scope = scope;
    state.collection = collection;
    // "#installieren" stehen lassen, damit der Hinweis von app.js nicht verloren geht
    if (window.location.hash && window.location.hash !== "#installieren" && window.location.hash !== scopeHash()) {
        history.replaceState(null, "", scopeHash());
    }

    renderTabs();
    loadCategories();
    reload();
}

init();
