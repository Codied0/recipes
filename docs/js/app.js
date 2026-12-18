// Gemeinsame Funktionen für alle Seiten

const IMAGE_BUCKET = "recipe-images";

const isConfigured = /^https:\/\/.+\.supabase\.co\/?$/.test(SUPABASE_URL) && !SUPABASE_KEY.startsWith("DEIN-");
const sb = isConfigured ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY) : null;

function requireConfig() {
    if (!sb) throw new Error("Supabase ist noch nicht eingerichtet (docs/js/config.js).");
}

// Supabase-Fehler in verständliche Meldungen übersetzen
function toError(error) {
    if (!error) return new Error("Unbekannter Fehler.");
    if (error instanceof TypeError || /fetch/i.test(error.message || "")) {
        return new Error("Keine Verbindung zur Datenbank. Bitte Internet prüfen.");
    }
    if (error.code === "42501" || error.code === "PGRST301" || /row-level security|permission/i.test(error.message || "")) {
        return new Error("Keine Berechtigung. Bitte neu anmelden.");
    }
    if (error.code === "23514") {
        return new Error("Ein Wert ist ungültig (" + (error.message || "") + ").");
    }
    return new Error(error.message || "Unbekannter Fehler.");
}


// ---------- Daten ----------

function imageOf(row) {
    if (row.image_path) return sb.storage.from(IMAGE_BUCKET).getPublicUrl(row.image_path).data.publicUrl;
    return row.image_url || null;
}

// Fotos aus Supabase per CORS laden, damit der Service Worker sie offline speichern kann
function isOwnImage(url) {
    return Boolean(url) && url.startsWith(SUPABASE_URL.replace(/\/$/, "") + "/storage/");
}

function imageTag(url, alt = "", extra = "") {
    const cors = isOwnImage(url) ? ' crossorigin="anonymous"' : "";
    return `<img src="${escapeHtml(url)}" alt="${escapeHtml(alt)}"${cors} ${extra}>`;
}

function toSummary(row) {
    return {
        id: row.id,
        title: row.title,
        description: row.description,
        category: row.category,
        tags: row.tags || [],
        servings: row.servings,
        prepTimeMinutes: row.prep_time_minutes,
        cookTimeMinutes: row.cook_time_minutes,
        difficulty: row.difficulty,
        image: imageOf(row),
        imagePath: row.image_path,
        imageUrl: row.image_url,
        collectionId: row.collection_id ?? null,
        ingredientNames: (row.ingredients || []).map(i => i.name)
    };
}

// Leere Werte weglassen, damit die Standardwerte der Datenbank greifen
function compactArgs(args) {
    const result = {};
    for (const [key, value] of Object.entries(args)) {
        if (value === null || value === undefined || value === "") continue;
        result[key] = value;
    }
    return result;
}

/**
 * Rezepte seitenweise vom Server suchen.
 * scope: "mine" | "collection" | "favorites"
 * Liefert { recipes, total }.
 */
async function searchRecipes({ scope = "mine", collection = null, category = null, query = "", limit = 48, offset = 0 } = {}) {
    requireConfig();
    const args = compactArgs({
        q: (query || "").trim(),
        p_collection: scope === "collection" ? collection : null,
        p_scope: scope,
        p_category: category,
        p_limit: limit,
        p_offset: offset
    });
    const { data, error } = await sb.rpc("search_recipes", args, { get: true });
    if (error) throw toError(error);
    const rows = Array.isArray(data) ? data : [];
    const total = rows.length ? Number(rows[0].total_count) || 0 : 0;
    return { recipes: rows.map(toSummary), total };
}

/** Kategorien, die im gewählten Bereich vorkommen */
async function fetchCategories(scope = "mine", collection = null) {
    requireConfig();
    const args = compactArgs({
        p_scope: scope,
        p_collection: scope === "collection" ? collection : null
    });
    const { data, error } = await sb.rpc("recipe_categories", args, { get: true });
    if (error) throw toError(error);
    if (!Array.isArray(data)) return [];
    // je nach Rückgabetyp: Liste von Texten oder von Zeilen
    return data
        .map(item => (item && typeof item === "object") ? (item.category ?? item.recipe_categories ?? Object.values(item)[0]) : item)
        .filter(c => typeof c === "string" && c);
}

/** Sammlungen, die der aktuelle Benutzer sehen darf */
async function fetchCollections() {
    requireConfig();
    const { data, error } = await sb
        .from("collections")
        .select("id, name, source_name, source_url, license_note, is_public")
        .order("name");
    if (error) throw toError(error);
    return data || [];
}

async function fetchRecipe(id) {
    requireConfig();
    const { data, error } = await sb
        .from("recipes")
        .select("*, ingredients(*), steps(*), collection:collections(id, name, source_name, source_url, license_note)")
        .eq("id", id)
        .maybeSingle();
    if (error) throw toError(error);
    if (!data) return null;

    const byPosition = (a, b) => a.position - b.position;
    return {
        ...toSummary(data),
        notes: data.notes,
        source: data.source,
        collection: data.collection || null,
        imageCredit: data.image_credit || null,
        imageSuggested: data.image_suggested === true,
        externalId: data.external_id ?? null,
        ingredients: [...(data.ingredients || [])].sort(byPosition).map(i => ({
            group: i.group_name,
            amount: i.amount == null ? null : Number(i.amount),
            unit: i.unit,
            name: i.name,
            note: i.note
        })),
        steps: [...(data.steps || [])].sort(byPosition).map(s => s.text)
    };
}


// ---------- Favoriten ----------

async function isFavorite(recipeId) {
    if (!sb || !currentUser.loggedIn) return false;
    const { data, error } = await sb
        .from("favorites")
        .select("recipe_id")
        .eq("recipe_id", recipeId)
        .maybeSingle();
    if (error) throw toError(error);
    return Boolean(data);
}

async function setFavorite(recipeId, on) {
    requireConfig();
    if (on) {
        const { error } = await sb.from("favorites").insert({ recipe_id: recipeId });
        if (error && error.code !== "23505") throw toError(error);
    } else {
        const { error } = await sb.from("favorites").delete().eq("recipe_id", recipeId);
        if (error) throw toError(error);
    }
}

/** Rezept zurück ins Import-Format (zum Weitergeben oder Bearbeiten mit der KI) */
function toImportFormat(recipe) {
    return {
        format: "rezeptmanager",
        version: 1,
        recipes: [{
            title: recipe.title,
            description: recipe.description,
            category: recipe.category,
            tags: recipe.tags,
            servings: recipe.servings,
            prepTimeMinutes: recipe.prepTimeMinutes,
            cookTimeMinutes: recipe.cookTimeMinutes,
            difficulty: recipe.difficulty,
            ingredients: recipe.ingredients,
            steps: recipe.steps,
            notes: recipe.notes,
            source: recipe.source,
            imageUrl: recipe.imageUrl
        }]
    };
}


// ---------- Anmeldung ----------

let currentUser = { admin: false, loggedIn: false, email: null };

async function loadUser() {
    if (!sb) return currentUser;
    const { data } = await sb.auth.getSession();
    const session = data.session;
    if (!session) return currentUser;

    const { data: admin } = await sb.rpc("is_admin");
    currentUser = { admin: admin === true, loggedIn: true, email: session.user.email };
    return currentUser;
}

// Blendet Elemente mit data-admin / data-guest passend zum Anmeldestatus ein
async function initAuth() {
    try {
        await loadUser();
    } catch {
        // offline o. Ä. – als Gast behandeln
    }

    document.querySelectorAll("[data-admin]").forEach(el => { el.hidden = !currentUser.admin; });
    document.querySelectorAll("[data-guest]").forEach(el => { el.hidden = currentUser.loggedIn; });
    document.querySelectorAll("[data-logged-in]").forEach(el => { el.hidden = !currentUser.loggedIn; });

    const userEmail = document.getElementById("userEmail");
    if (userEmail) userEmail.textContent = currentUser.email || "";

    const logoutButton = document.getElementById("logoutButton");
    if (logoutButton && !logoutButton.dataset.bound) {
        logoutButton.dataset.bound = "1";
        logoutButton.addEventListener("click", signOutAndReload);
    }
    return currentUser;
}

// Der Service Worker speichert Rezeptdaten nach Adresse, nicht nach Konto.
// Beim Abmelden bzw. Kontowechsel löschen, damit auf geteilten Geräten keine
// privaten Sammlungen oder fremden Favoriten offline sichtbar bleiben.
async function clearPrivateCaches() {
    try {
        localStorage.removeItem("offlinePrefetchAt");
        if (!("caches" in window)) return;
        const keys = await caches.keys();
        await Promise.all(keys.filter(k => k.startsWith("data-")).map(k => caches.delete(k)));
    } catch {
        // Speicher nicht verfügbar – nichts zu löschen
    }
}

async function signOutAndReload() {
    try {
        await sb.auth.signOut();
    } catch {
        // offline: die lokale Sitzung wird trotzdem entfernt
    }
    await clearPrivateCaches();
    window.location.reload();
}

// Auch beim automatischen Abmelden (z. B. abgelaufene Sitzung in einem anderen Tab)
if (sb) {
    sb.auth.onAuthStateChange(event => {
        if (event === "SIGNED_OUT") clearPrivateCaches();
    });
}


// ---------- Hilfsfunktionen ----------

function escapeHtml(text) {
    return String(text ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function getUrlParam(name) {
    return new URLSearchParams(window.location.search).get(name);
}

function formatDuration(minutes) {
    if (!minutes) return null;
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    if (!h) return `${m} Min.`;
    return m ? `${h} Std. ${m} Min.` : `${h} Std.`;
}

const FRACTIONS = [[0.25, "¼"], [1 / 3, "⅓"], [0.5, "½"], [2 / 3, "⅔"], [0.75, "¾"]];
const METRIC_UNITS = ["g", "mg", "ml", "cl"];

function formatAmount(value, unit) {
    if (value == null || !isFinite(value)) return "";

    if (!METRIC_UNITS.includes(unit) && value < 20) {
        const whole = Math.floor(value);
        const rest = value - whole;
        if (rest < 0.04) return String(whole || "");
        for (const [fraction, symbol] of FRACTIONS) {
            if (Math.abs(rest - fraction) < 0.04) return (whole || "") + symbol;
        }
    }

    const rounded = value >= 100 ? Math.round(value) : Math.round(value * 10) / 10;
    return rounded.toLocaleString("de-DE");
}

function fileNameFor(title) {
    const slug = title.toLowerCase()
        .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
        .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    return (slug || "rezept") + ".json";
}

function downloadJson(data, fileName) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Kurze Meldung am unteren Bildschirmrand
function showToast(message, isError = false) {
    let toast = document.getElementById("toast");
    if (!toast) {
        toast = document.createElement("div");
        toast.id = "toast";
        toast.setAttribute("role", "status");
        document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.toggle("error", isError);
    toast.classList.add("visible");
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(() => toast.classList.remove("visible"), 3000);
}

// ---------- App (PWA) ----------

if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
        navigator.serviceWorker.register("sw.js").catch(() => {
            // z. B. in privaten Fenstern nicht erlaubt – Seite funktioniert trotzdem
        });
    });
}

const isStandalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent)
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

// Hinweis, wenn keine Internetverbindung besteht
function updateOnlineState() {
    let banner = document.getElementById("offlineBanner");
    if (navigator.onLine) {
        banner?.remove();
        return;
    }
    if (!banner) {
        banner = document.createElement("div");
        banner.id = "offlineBanner";
        banner.setAttribute("role", "status");
        banner.textContent = "Offline – du siehst gespeicherte Rezepte";
        document.querySelector(".topbar")?.after(banner);
    }
}

window.addEventListener("online", updateOnlineState);
window.addEventListener("offline", updateOnlineState);
updateOnlineState();

// "Als App installieren"
//   Chrome/Edge (Android, PC): echter Installieren-Knopf, sobald der Browser es anbietet
//   iPhone/iPad: Anleitung über das Teilen-Menü
//   andere Android-Browser: Anleitung über das Browser-Menü
//   In-App-Browser (WhatsApp, Instagram …): Hinweis, die Seite im Browser zu öffnen
let installPrompt = null;
const INSTALL_DISMISSED_KEY = "installHintDismissed";
const isMobile = /android|iphone|ipad|ipod/i.test(navigator.userAgent) || isIos;
const isInAppBrowser = /FBAN|FBAV|Instagram|WhatsApp|Line\/|Snapchat|TikTok|; wv\)/i.test(navigator.userAgent);
const isSamsung = /SamsungBrowser/i.test(navigator.userAgent);

function installHintHtml() {
    if (installPrompt) {
        return {
            text: "Schneller Zugriff, auch offline",
            button: `<button type="button" class="button primary small" data-install>Installieren</button>`
        };
    }
    if (isInAppBrowser) {
        return { text: "Öffne die Seite dafür in Chrome bzw. Safari (Menü → „Im Browser öffnen“)" };
    }
    if (isIos) {
        return { text: `Tippe auf <span class="shareIcon" aria-label="Teilen"></span> und dann „Zum Home-Bildschirm“` };
    }
    if (isSamsung) {
        return { text: "Tippe auf ☰ und dann „Seite hinzufügen zu“ → „Startbildschirm“" };
    }
    return { text: "Tippe im Browser auf ⋮ und dann „App installieren“ oder „Zum Startbildschirm hinzufügen“" };
}

function showInstallBanner(force = false) {
    const banner = document.getElementById("installBanner");
    if (!banner || isStandalone) return;
    if (!force && localStorage.getItem(INSTALL_DISMISSED_KEY)) return;
    if (!installPrompt && !isMobile) return;

    const hint = installHintHtml();
    banner.innerHTML = `
        <img src="icons/icon-192.png" alt="" width="40" height="40">
        <div><strong>Als App installieren</strong><small>${hint.text}</small></div>
        ${hint.button || ""}
        <button type="button" class="iconButton" data-dismiss aria-label="Schließen">✕</button>
    `;
    banner.hidden = false;

    banner.querySelector("[data-install]")?.addEventListener("click", async () => {
        installPrompt.prompt();
        await installPrompt.userChoice;
        installPrompt = null;
        banner.hidden = true;
    });
    banner.querySelector("[data-dismiss]").addEventListener("click", () => {
        localStorage.setItem(INSTALL_DISMISSED_KEY, "1");
        banner.hidden = true;
    });
}

window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    installPrompt = event;
    showInstallBanner();
});

window.addEventListener("appinstalled", () => {
    const banner = document.getElementById("installBanner");
    if (banner) banner.hidden = true;
    document.getElementById("installLink")?.setAttribute("hidden", "");
});

// Link in der Fußzeile: Hinweis jederzeit wieder anzeigen, auch nach dem Wegklicken
const installLink = document.getElementById("installLink");
if (installLink && !isStandalone) {
    installLink.hidden = false;
    installLink.addEventListener("click", () => {
        if (!document.getElementById("installBanner")) {
            window.location.href = "./#installieren";
            return;
        }
        showInstallBanner(true);
        window.scrollTo({ top: 0, behavior: "smooth" });
    });
}

if (window.location.hash === "#installieren") {
    showInstallBanner(true);
} else if (isMobile) {
    // kurz warten, ob der Browser einen echten Installieren-Knopf anbietet
    setTimeout(() => showInstallBanner(), 1500);
}


async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return;
    }
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    if (!ok) throw new Error("Kopieren nicht möglich");
}
