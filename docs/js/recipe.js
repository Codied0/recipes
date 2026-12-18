// Rezeptansicht

const DIFFICULTY_LABEL = { einfach: "Einfach", mittel: "Mittel", schwer: "Schwer" };

const id = getUrlParam("id");
let recipe = null;
let servings = 1;
const doneIngredients = new Set();

// Anmelden-Link führt nach der Anmeldung zurück zu diesem Rezept
document.getElementById("loginLink").href = "login.html?next="
    + encodeURIComponent(/^\d+$/.test(id || "") ? `recipe.html?id=${id}` : "index.html");

// Nur http(s)-Links aus Daten übernehmen
function safeUrl(value) {
    return typeof value === "string" && /^https?:\/\//i.test(value) ? value : null;
}

function externalLink(url, text) {
    return `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(text)}</a>`;
}


// ---------- Darstellung ----------

function renderHero() {
    const hero = document.getElementById("recipeHero");
    if (recipe.image) {
        hero.innerHTML = imageTag(recipe.image, recipe.title);
        hero.hidden = false;
    } else {
        hero.innerHTML = "";
        hero.hidden = true;
    }
    document.getElementById("removePhotoButton").hidden = !(currentUser.admin && recipe.imagePath);
    document.getElementById("photoButton").textContent = recipe.imagePath ? "Foto ändern" : "Foto hinzufügen";
    renderCredit();
}

// Bildnachweis unter dem Foto (nur für fremde Fotos, nicht für eigene Uploads)
function renderCredit() {
    const box = document.getElementById("imageCredit");
    const credit = recipe.imageCredit;
    const showsExternal = Boolean(recipe.image) && !recipe.imagePath;
    const parts = [];

    if (showsExternal && credit && typeof credit === "object") {
        const name = credit.photographer || "Unbekannt";
        const nameUrl = safeUrl(credit.photographer_url);
        const sourceName = credit.source || "Pexels";
        const sourceUrl = safeUrl(credit.url);
        parts.push(`<span>Foto: ${nameUrl ? externalLink(nameUrl, name) : escapeHtml(name)}`
            + ` / ${sourceUrl ? externalLink(sourceUrl, sourceName) : escapeHtml(sourceName)}</span>`);
    }

    if (showsExternal && recipe.imageSuggested && currentUser.admin) {
        parts.push(`
            <span class="suggestedRow">
                <span class="suggestedLabel">Automatisch ausgewählt</span>
                <button type="button" class="button small" data-accept-photo>Übernehmen</button>
                <button type="button" class="button small" data-other-photo>Anderes wählen</button>
            </span>
        `);
    }

    box.innerHTML = parts.join("");
    box.hidden = parts.length === 0;
}

function renderFacts() {
    const facts = [];
    const total = (recipe.prepTimeMinutes || 0) + (recipe.cookTimeMinutes || 0);
    if (total) {
        const parts = [];
        if (recipe.prepTimeMinutes) parts.push(`${formatDuration(recipe.prepTimeMinutes)} Arbeit`);
        if (recipe.cookTimeMinutes) parts.push(`${formatDuration(recipe.cookTimeMinutes)} Garen`);
        facts.push(["Gesamtzeit", formatDuration(total), parts.length > 1 ? parts.join(" + ") : null]);
    }
    if (recipe.difficulty) facts.push(["Schwierigkeit", DIFFICULTY_LABEL[recipe.difficulty], null]);
    facts.push(["Portionen", String(recipe.servings), null]);

    document.getElementById("recipeFacts").innerHTML = facts.map(([label, value, detail]) => `
        <li>
            <span class="factLabel">${escapeHtml(label)}</span>
            <span class="factValue">${escapeHtml(value)}</span>
            ${detail ? `<span class="factDetail">${escapeHtml(detail)}</span>` : ""}
        </li>
    `).join("");
}

function renderIngredients() {
    const factor = servings / recipe.servings;
    let html = "";
    let currentGroup;

    recipe.ingredients.forEach((ing, index) => {
        if (ing.group !== currentGroup) {
            if (currentGroup !== undefined) html += "</ul>";
            currentGroup = ing.group;
            if (ing.group) html += `<h3 class="groupTitle">${escapeHtml(ing.group)}</h3>`;
            html += `<ul class="ingredientList">`;
        }

        const amount = ing.amount != null ? formatAmount(ing.amount * factor, ing.unit) : "";
        const quantity = [amount, ing.unit].filter(Boolean).join(" ");
        const done = doneIngredients.has(index);

        html += `
            <li class="ingredientItem${done ? " done" : ""}" data-index="${index}" role="checkbox" aria-checked="${done}" tabindex="0">
                <span class="check" aria-hidden="true"></span>
                <span class="qty">${escapeHtml(quantity)}</span>
                <span class="ingName">${escapeHtml(ing.name)}${ing.note ? ` <small>${escapeHtml(ing.note)}</small>` : ""}</span>
            </li>
        `;
    });
    html += "</ul>";

    document.getElementById("recipeIngredients").innerHTML = html;
    document.getElementById("servingsLabel").textContent = `${servings} ${servings === 1 ? "Portion" : "Portionen"}`;
    document.getElementById("servingsMinus").disabled = servings <= 1;
}

function renderSteps() {
    document.getElementById("recipeSteps").innerHTML = recipe.steps.map((step, index) => `
        <li class="step" role="checkbox" aria-checked="false" tabindex="0">
            <span class="stepNum" aria-hidden="true">${index + 1}</span>
            <p>${escapeHtml(step)}</p>
        </li>
    `).join("");
}

function renderFooter() {
    const parts = [];
    if (recipe.tags.length) {
        parts.push(`<div class="tagList">${recipe.tags.map(t => `<span class="tag">#${escapeHtml(t)}</span>`).join("")}</div>`);
    }
    const sourceUrl = safeUrl(recipe.source);
    const collection = recipe.collection;

    if (collection) {
        const collectionSourceUrl = safeUrl(collection.source_url);
        const sourceName = collection.source_name
            ? (collectionSourceUrl ? externalLink(collectionSourceUrl, collection.source_name) : escapeHtml(collection.source_name))
            : "";
        parts.push(`
            <div class="collectionNote">
                <p>Aus der Sammlung „${escapeHtml(collection.name)}“${sourceName ? ` · Quelle: ${sourceName}` : ""}</p>
                ${sourceUrl ? `<a href="${escapeHtml(sourceUrl)}" class="button small primary originalLink" target="_blank" rel="noopener noreferrer">Original ansehen</a>` : ""}
                ${collection.license_note ? `<p class="licenseNote">${escapeHtml(collection.license_note)}</p>` : ""}
            </div>
        `);
    }

    if (recipe.source && !(collection && sourceUrl)) {
        const source = sourceUrl ? externalLink(sourceUrl, recipe.source) : escapeHtml(recipe.source);
        parts.push(`<p class="muted">Quelle: ${source}</p>`);
    }
    document.getElementById("recipeFooter").innerHTML = parts.join("");
}

function render() {
    document.title = `${recipe.title} – Rezeptmanager`;
    document.getElementById("recipeTitle").textContent = recipe.title;
    document.getElementById("recipeCategory").textContent = recipe.category || "";
    document.getElementById("recipeCategory").hidden = !recipe.category;
    document.getElementById("recipeDescription").textContent = recipe.description || "";
    document.getElementById("recipeDescription").hidden = !recipe.description;

    document.getElementById("notesSection").hidden = !recipe.notes;
    document.getElementById("recipeNotes").textContent = recipe.notes || "";

    renderHero();
    renderFacts();
    renderIngredients();
    renderSteps();
    renderFooter();
}


// ---------- Interaktion ----------

function toggleOnActivate(container, selector, handler) {
    container.addEventListener("click", event => {
        const item = event.target.closest(selector);
        if (item) handler(item);
    });
    container.addEventListener("keydown", event => {
        if (event.key !== " " && event.key !== "Enter") return;
        const item = event.target.closest(selector);
        if (item) {
            event.preventDefault();
            handler(item);
        }
    });
}

toggleOnActivate(document.getElementById("recipeIngredients"), ".ingredientItem", item => {
    const index = Number(item.dataset.index);
    if (doneIngredients.has(index)) doneIngredients.delete(index);
    else doneIngredients.add(index);
    item.classList.toggle("done");
    item.setAttribute("aria-checked", doneIngredients.has(index));
});

toggleOnActivate(document.getElementById("recipeSteps"), ".step", item => {
    item.classList.toggle("done");
    item.setAttribute("aria-checked", item.classList.contains("done"));
});

document.getElementById("servingsMinus").addEventListener("click", () => {
    if (servings > 1) {
        servings--;
        renderIngredients();
    }
});

document.getElementById("servingsPlus").addEventListener("click", () => {
    servings++;
    renderIngredients();
});

// Tabs (nur auf schmalen Bildschirmen sichtbar)
document.querySelector(".segmented").addEventListener("click", event => {
    const button = event.target.closest("[data-tab]");
    if (!button) return;
    document.getElementById("recipeContent").dataset.tab = button.dataset.tab;
    document.querySelectorAll(".segmented [data-tab]").forEach(b => {
        b.setAttribute("aria-selected", b === button);
    });
});

// Teilen
document.getElementById("shareButton").addEventListener("click", async () => {
    const data = { title: recipe?.title || document.title, url: window.location.href };
    if (navigator.share) {
        try {
            await navigator.share(data);
        } catch {
            // abgebrochen
        }
        return;
    }
    try {
        await copyText(data.url);
        showToast("Link kopiert");
    } catch {
        showToast("Link konnte nicht kopiert werden", true);
    }
});

// Kochmodus: Bildschirm anlassen (nur mit HTTPS verfügbar)
let wakeLock = null;
const wakeLockToggle = document.getElementById("wakeLockToggle");

async function requestWakeLock() {
    try {
        wakeLock = await navigator.wakeLock.request("screen");
        wakeLock.addEventListener("release", () => { wakeLock = null; });
    } catch {
        wakeLockToggle.checked = false;
        showToast("Kochmodus nicht verfügbar", true);
    }
}

if ("wakeLock" in navigator) {
    document.getElementById("wakeLockRow").hidden = false;
    wakeLockToggle.addEventListener("change", () => {
        if (wakeLockToggle.checked) requestWakeLock();
        else if (wakeLock) wakeLock.release();
    });
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible" && wakeLockToggle.checked && !wakeLock) {
            requestWakeLock();
        }
    });
}


// ---------- Admin: Foto & Löschen ----------

function resizeImage(file, maxSize = 1600) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error("Bild konnte nicht gelesen werden."));
        };
        img.onload = () => {
            const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
            const canvas = document.createElement("canvas");
            canvas.width = Math.round(img.width * scale);
            canvas.height = Math.round(img.height * scale);
            canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
            URL.revokeObjectURL(url);
            canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Bild konnte nicht umgewandelt werden.")),
                "image/jpeg", 0.85);
        };
        img.src = url;
    });
}

async function removeStoredImage(path) {
    if (path) await sb.storage.from(IMAGE_BUCKET).remove([path]);
}

const photoInput = document.getElementById("photoInput");
document.getElementById("photoButton").addEventListener("click", () => photoInput.click());

photoInput.addEventListener("change", async () => {
    const file = photoInput.files[0];
    photoInput.value = "";
    if (!file) return;
    try {
        showToast("Foto wird hochgeladen …");
        const blob = await resizeImage(file);
        const path = `${recipe.id}/${Date.now()}.jpg`;

        const upload = await sb.storage.from(IMAGE_BUCKET).upload(path, blob, {
            contentType: "image/jpeg",
            cacheControl: "31536000"
        });
        if (upload.error) throw toError(upload.error);

        const { error } = await sb.from("recipes").update({ image_path: path }).eq("id", recipe.id);
        if (error) {
            await removeStoredImage(path);
            throw toError(error);
        }

        await removeStoredImage(recipe.imagePath);
        recipe.imagePath = path;
        recipe.image = imageOf({ image_path: path });
        renderHero();
        showToast("Foto gespeichert");
    } catch (error) {
        showToast(error.message, true);
    }
});

document.getElementById("removePhotoButton").addEventListener("click", async () => {
    if (!confirm("Foto wirklich entfernen?")) return;
    try {
        const { error } = await sb.from("recipes").update({ image_path: null }).eq("id", recipe.id);
        if (error) throw toError(error);
        await removeStoredImage(recipe.imagePath);
        recipe.imagePath = null;
        recipe.image = recipe.imageUrl || null;
        renderHero();
        showToast("Foto entfernt");
    } catch (error) {
        showToast(error.message, true);
    }
});

document.getElementById("exportButton").addEventListener("click", () => {
    downloadJson(toImportFormat(recipe), fileNameFor(recipe.title));
});

document.getElementById("deleteButton").addEventListener("click", async () => {
    if (!confirm(`Rezept „${recipe.title}“ wirklich löschen?`)) return;
    try {
        const { error } = await sb.from("recipes").delete().eq("id", recipe.id);
        if (error) throw toError(error);
        await removeStoredImage(recipe.imagePath);
        window.location.href = "./";
    } catch (error) {
        showToast(error.message, true);
    }
});


// ---------- Favoriten ----------

const favoriteButton = document.getElementById("favoriteButton");
let favoriteBusy = false;

function renderFavorite(on) {
    favoriteButton.setAttribute("aria-pressed", String(on));
    favoriteButton.classList.toggle("active", on);
    const label = on ? "Aus Favoriten entfernen" : "Als Favorit merken";
    favoriteButton.setAttribute("aria-label", label);
    favoriteButton.title = label;
}

async function loadFavorite() {
    if (!currentUser.loggedIn || !recipe) return;
    try {
        renderFavorite(await isFavorite(recipe.id));
    } catch {
        // offline o. Ä. – Herz bleibt leer
    }
}

favoriteButton.addEventListener("click", async () => {
    if (!recipe || favoriteBusy) return;
    const wasOn = favoriteButton.getAttribute("aria-pressed") === "true";
    favoriteBusy = true;
    renderFavorite(!wasOn); // sofort anzeigen, bei Fehler zurücksetzen
    try {
        await setFavorite(recipe.id, !wasOn);
        showToast(wasOn ? "Aus Favoriten entfernt" : "Zu Favoriten hinzugefügt");
    } catch (error) {
        renderFavorite(wasOn);
        showToast(error.message || "Favorit konnte nicht gespeichert werden", true);
    } finally {
        favoriteBusy = false;
    }
});


// ---------- Admin: Fotovorschläge ----------

const photoDialog = document.getElementById("photoDialog");
const photoQuery = document.getElementById("photoQuery");
const photoGrid = document.getElementById("photoGrid");
const photoDialogStatus = document.getElementById("photoDialogStatus");
let suggestedPhotos = [];
let photoRequestId = 0;
let photoSaving = false;

function openPhotoDialog() {
    if (!recipe) return;
    photoQuery.value = recipe.title;
    document.getElementById("photoDialogNote").hidden = !recipe.imagePath;
    if (typeof photoDialog.showModal === "function") {
        if (!photoDialog.open) photoDialog.showModal();
    } else {
        photoDialog.setAttribute("open", "");
    }
    searchPhotos();
}

function closePhotoDialog() {
    if (typeof photoDialog.close === "function") photoDialog.close();
    else photoDialog.removeAttribute("open");
}

async function photoErrorMessage(error) {
    const status = error?.context?.status;
    if (!navigator.onLine) return "Keine Verbindung. Bitte Internet prüfen.";
    if (status === 404 || /not found|failed to send a request/i.test(error?.message || "")) {
        return "Fotovorschläge sind noch nicht eingerichtet.";
    }
    if (status === 401 || status === 403) return "Keine Berechtigung. Bitte neu anmelden.";
    try {
        const body = await error?.context?.json?.();
        if (body?.error) return String(body.error);
    } catch {
        // kein JSON
    }
    return "Fotovorschläge konnten nicht geladen werden.";
}

async function searchPhotos() {
    const query = photoQuery.value.trim();
    if (!query) return;
    const requestId = ++photoRequestId;
    suggestedPhotos = [];
    photoGrid.innerHTML = "";
    photoDialogStatus.textContent = "Suche Fotos …";
    photoDialogStatus.hidden = false;

    try {
        const { data, error } = await sb.functions.invoke("photos", { body: { mode: "suggest", query } });
        if (requestId !== photoRequestId) return;
        if (error) throw error;
        if (data?.error) throw new Error(String(data.error));

        suggestedPhotos = (Array.isArray(data?.photos) ? data.photos : [])
            .filter(p => safeUrl(p?.src))
            .slice(0, 8);
        if (!suggestedPhotos.length) {
            photoDialogStatus.textContent = "Keine Fotos gefunden. Versuche einen anderen Suchbegriff.";
            return;
        }
        photoDialogStatus.hidden = true;
        photoGrid.innerHTML = suggestedPhotos.map((p, index) => `
            <button type="button" class="photoOption" data-index="${index}"
                aria-label="${escapeHtml(p.alt || `Foto von ${p.photographer || "unbekannt"}`)} auswählen">
                <img src="${escapeHtml(safeUrl(p.thumb) || p.src)}" alt="" loading="lazy" decoding="async">
                ${p.photographer ? `<span class="photoBy">${escapeHtml(p.photographer)}</span>` : ""}
            </button>
        `).join("");
    } catch (error) {
        if (requestId !== photoRequestId) return;
        photoDialogStatus.textContent = error instanceof Error && !error.context && error.message && !/fetch/i.test(error.message)
            ? error.message
            : await photoErrorMessage(error);
        photoDialogStatus.hidden = false;
    }
}

async function choosePhoto(photo, button) {
    if (photoSaving) return;
    photoSaving = true;
    photoGrid.querySelectorAll(".photoOption").forEach(b => { b.disabled = true; });
    button?.classList.add("selected");

    const credit = {
        photographer: photo.photographer || null,
        photographer_url: safeUrl(photo.photographer_url),
        url: safeUrl(photo.url),
        source: "Pexels"
    };
    try {
        const { error } = await sb.from("recipes")
            .update({ image_url: photo.src, image_credit: credit, image_suggested: false })
            .eq("id", recipe.id);
        if (error) throw toError(error);

        recipe.imageUrl = photo.src;
        recipe.imageCredit = credit;
        recipe.imageSuggested = false;
        if (!recipe.imagePath) recipe.image = photo.src;
        renderHero();
        closePhotoDialog();
        showToast(recipe.imagePath ? "Foto gespeichert (eigenes Foto hat Vorrang)" : "Foto gespeichert");
    } catch (error) {
        button?.classList.remove("selected");
        showToast(error.message, true);
    } finally {
        photoSaving = false;
        photoGrid.querySelectorAll(".photoOption").forEach(b => { b.disabled = false; });
    }
}

document.getElementById("suggestPhotoButton").addEventListener("click", openPhotoDialog);
document.getElementById("photoDialogClose").addEventListener("click", closePhotoDialog);

document.getElementById("photoSearchForm").addEventListener("submit", event => {
    event.preventDefault();
    searchPhotos();
});

photoGrid.addEventListener("click", event => {
    const button = event.target.closest(".photoOption");
    if (!button) return;
    const photo = suggestedPhotos[Number(button.dataset.index)];
    if (photo) choosePhoto(photo, button);
});

// Klick auf den abgedunkelten Hintergrund schließt den Dialog
photoDialog.addEventListener("click", event => {
    if (event.target === photoDialog) closePhotoDialog();
});

// "Übernehmen" / "Anderes wählen" beim automatisch gewählten Foto
document.getElementById("imageCredit").addEventListener("click", async event => {
    if (event.target.closest("[data-other-photo]")) {
        openPhotoDialog();
        return;
    }
    const accept = event.target.closest("[data-accept-photo]");
    if (!accept) return;
    accept.disabled = true;
    try {
        const { error } = await sb.from("recipes").update({ image_suggested: false }).eq("id", recipe.id);
        if (error) throw toError(error);
        recipe.imageSuggested = false;
        renderCredit();
        showToast("Foto übernommen");
    } catch (error) {
        accept.disabled = false;
        showToast(error.message, true);
    }
});


// ---------- Laden ----------

async function load() {
    await initAuth();
    try {
        if (!/^\d+$/.test(id || "")) throw Object.assign(new Error(), { status: 404 });
        recipe = await fetchRecipe(Number(id));
        if (!recipe) throw Object.assign(new Error(), { status: 404 });
        servings = recipe.servings;
        render();
        document.getElementById("recipe").hidden = false;
        loadFavorite();
    } catch (error) {
        document.getElementById("notFound").hidden = false;
        if (error.status !== 404) {
            document.querySelector("#notFound h2").textContent = "Fehler beim Laden";
            document.querySelector("#notFound p").textContent = error.message;
        }
    } finally {
        document.getElementById("loading").hidden = true;
    }
}

load();
