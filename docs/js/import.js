// Import von KI-Importdateien (Datensätze: siehe dataset-import.js)

const importText = document.getElementById("importText");
const importButton = document.getElementById("importButton");
const preview = document.getElementById("preview");
const importErrors = document.getElementById("importErrors");
const importResult = document.getElementById("importResult");

let parsed = null;


// ---------- Abmelden (Anmeldung über login.html) ----------

document.getElementById("logoutButton2").addEventListener("click", signOutAndReload);


// ---------- Prompt kopieren ----------

document.getElementById("copyPrompt").addEventListener("click", async () => {
    try {
        const response = await fetch("import-format/KI-Prompt.md");
        const text = await response.text();
        // Nur den eigentlichen Prompt (nach der Trennlinie) kopieren
        const prompt = text.split(/\r?\n---\r?\n/).pop().trim();
        await copyText(prompt);
        showToast("Prompt kopiert – jetzt in die KI einfügen");
    } catch {
        showToast("Kopieren fehlgeschlagen", true);
    }
});


// ---------- JSON einlesen ----------

// Toleriert Codeblöcke (```json) und Text vor/nach dem JSON
function extractJson(text) {
    let cleaned = text.trim()
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```\s*$/, "");
    const first = cleaned.search(/[{[]/);
    const last = Math.max(cleaned.lastIndexOf("}"), cleaned.lastIndexOf("]"));
    if (first > 0 || (last > -1 && last < cleaned.length - 1)) {
        cleaned = cleaned.slice(Math.max(first, 0), last + 1);
    }
    return JSON.parse(cleaned);
}

// Auch ein einzelnes Rezept oder eine Liste von Rezepten akzeptieren
function wrap(data) {
    if (Array.isArray(data)) return { format: "rezeptmanager", version: 1, recipes: data };
    if (data && typeof data === "object" && !data.recipes && data.title) {
        return { format: "rezeptmanager", version: 1, recipes: [data] };
    }
    return data;
}

function updatePreview() {
    importErrors.hidden = true;
    importResult.hidden = true;
    const text = importText.value.trim();

    if (!text) {
        parsed = null;
        preview.hidden = true;
        importButton.disabled = true;
        return;
    }

    try {
        parsed = wrap(extractJson(text));
        const recipes = Array.isArray(parsed?.recipes) ? parsed.recipes : [];
        if (recipes.length === 0) throw new Error("Keine Rezepte gefunden.");

        preview.className = "preview ok";
        preview.innerHTML = `
            <strong>${recipes.length === 1 ? "1 Rezept erkannt" : `${recipes.length} Rezepte erkannt`}</strong>
            <ul>${recipes.map(r => `<li>${escapeHtml(r?.title || "(ohne Titel)")}</li>`).join("")}</ul>
        `;
        importButton.disabled = false;
        importButton.textContent = recipes.length === 1 ? "Rezept importieren" : `${recipes.length} Rezepte importieren`;
    } catch (error) {
        parsed = null;
        preview.className = "preview bad";
        preview.textContent = error instanceof SyntaxError
            ? "Kein gültiges JSON. Bitte die komplette Antwort der KI einfügen."
            : error.message;
        importButton.disabled = true;
        importButton.textContent = "Importieren";
    }
    preview.hidden = false;
}

importText.addEventListener("input", updatePreview);

document.getElementById("importFile").addEventListener("change", async event => {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    importText.value = await file.text();
    updatePreview();
});

const pasteButton = document.getElementById("pasteButton");
if (navigator.clipboard?.readText && window.isSecureContext) {
    pasteButton.hidden = false;
    pasteButton.addEventListener("click", async () => {
        try {
            importText.value = await navigator.clipboard.readText();
            updatePreview();
        } catch {
            showToast("Kein Zugriff auf die Zwischenablage", true);
        }
    });
}


// ---------- Importieren ----------

function showErrors(message, details = []) {
    importErrors.innerHTML = `
        <strong>${escapeHtml(message)}</strong>
        ${details.length ? `<ul>${details.map(d => `<li>${escapeHtml(d)}</li>`).join("")}</ul>
            <p>Tipp: Schick der KI diese Fehlermeldungen und lass sie die Datei korrigieren.</p>` : ""}
    `;
    importErrors.hidden = false;
}

document.getElementById("importForm").addEventListener("submit", async event => {
    event.preventDefault();
    if (!parsed) return;

    importButton.disabled = true;
    importErrors.hidden = true;

    try {
        const result = await validateImport(parsed);
        if (!result.ok) {
            showErrors("Die Importdatei enthält Fehler.", result.errors);
            importButton.disabled = false;
            return;
        }

        const { data, error } = await sb.rpc("import_recipes", {
            payload: result.data,
            replace_existing: document.getElementById("replaceExisting").checked
        });
        if (error) throw toError(error);

        importResult.innerHTML = `
            <h2>Fertig 🎉</h2>
            <ul class="resultList">
                ${data.map(r => `
                    <li>
                        <a href="recipe.html?id=${r.imported_id}">${escapeHtml(r.imported_title)}</a>
                        <span class="badge">${r.import_action === "updated" ? "aktualisiert" : "neu"}</span>
                    </li>
                `).join("")}
            </ul>
            <a href="./" class="button block">Zur Übersicht</a>
        `;
        importResult.hidden = false;
        importText.value = "";
        parsed = null;
        preview.hidden = true;
        importButton.textContent = "Importieren";
        importResult.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (error) {
        showErrors(error.message);
        importButton.disabled = false;
    }
});


// ---------- Sammlungen verwalten ----------

const collectionList = document.getElementById("collectionList");
const collectionsStatus = document.getElementById("collectionsStatus");
const DELETE_CHUNK = 200;
let deletingCollection = false;

async function countCollectionRecipes(collectionId) {
    const { count, error } = await sb.from("recipes")
        .select("id", { count: "exact", head: true })
        .eq("collection_id", collectionId);
    if (error) throw toError(error);
    return count || 0;
}

async function loadCollectionList() {
    try {
        const collections = await fetchCollections();
        const counts = await Promise.all(collections.map(c => countCollectionRecipes(c.id)));

        collectionsStatus.textContent = "Noch keine Sammlungen.";
        collectionsStatus.hidden = collections.length > 0;
        collectionList.innerHTML = collections.map((c, i) => `
            <li class="collectionItem">
                <div class="collectionInfo">
                    <a href="index.html#sammlung-${encodeURIComponent(c.id)}" class="collectionName">${escapeHtml(c.name)}</a>
                    <span class="muted">${counts[i].toLocaleString("de-DE")} ${counts[i] === 1 ? "Rezept" : "Rezepte"}
                        · ${c.is_public ? "öffentlich" : "nur angemeldet"}</span>
                </div>
                <button type="button" class="button small danger" data-delete-collection="${escapeHtml(c.id)}"
                    data-name="${escapeHtml(c.name)}" data-count="${counts[i]}">Löschen</button>
            </li>
        `).join("");
    } catch (error) {
        collectionList.innerHTML = "";
        collectionsStatus.textContent = error.message;
        collectionsStatus.hidden = false;
    }
}

function setDeleteProgress(done, total, text) {
    document.getElementById("deleteBar").max = Math.max(total, 1);
    document.getElementById("deleteBar").value = done;
    document.getElementById("deleteText").textContent = text;
}

// Löscht die Rezepte paketweise (vermeidet Zeitüberschreitungen bei großen Sammlungen),
// dann die Sammlung selbst. Zutaten, Schritte und Favoriten löscht die Datenbank mit.
async function deleteCollection(id, name, total) {
    let done = 0;
    setDeleteProgress(0, total, `Lösche „${name}“ …`);

    for (;;) {
        const { data: rows, error } = await sb.from("recipes")
            .select("id, image_path")
            .eq("collection_id", id)
            .order("id")
            .limit(DELETE_CHUNK);
        if (error) throw toError(error);
        if (!rows.length) break;

        const ids = rows.map(r => r.id);
        const { data: deleted, error: deleteError } = await sb.from("recipes").delete().in("id", ids).select("id");
        if (deleteError) throw toError(deleteError);
        // Ohne Schreibrecht löscht die Datenbank still 0 Zeilen – sonst Endlosschleife
        if (!deleted || deleted.length === 0) throw new Error("Keine Berechtigung zum Löschen. Bitte neu anmelden.");

        // Hochgeladene Fotos erst nach dem Löschen der Rezepte entfernen
        const paths = rows.map(r => r.image_path).filter(Boolean);
        if (paths.length) await sb.storage.from(IMAGE_BUCKET).remove(paths);

        done += rows.length;
        setDeleteProgress(done, total,
            `${done.toLocaleString("de-DE")} von ${total.toLocaleString("de-DE")} Rezepten gelöscht …`);
    }

    const { data: removed, error } = await sb.from("collections").delete().eq("id", id).select("id");
    if (error) throw toError(error);
    if (!removed || removed.length === 0) throw new Error("Die Sammlung konnte nicht gelöscht werden (keine Berechtigung).");
}

function warnWhileDeleting(event) {
    if (!deletingCollection) return;
    event.preventDefault();
    event.returnValue = "";
}

collectionList.addEventListener("click", async event => {
    const button = event.target.closest("[data-delete-collection]");
    if (!button || deletingCollection) return;

    const id = Number(button.dataset.deleteCollection);
    const name = button.dataset.name;
    const total = Number(button.dataset.count) || 0;

    // Zur Sicherheit den Namen eintippen lassen
    const answer = prompt(`Sammlung „${name}“ mit ${total.toLocaleString("de-DE")} Rezepten endgültig löschen?\n\n`
        + `Favoriten und hochgeladene Fotos dieser Rezepte werden ebenfalls gelöscht. `
        + `Das lässt sich nicht rückgängig machen.\n\nZum Bestätigen den Namen der Sammlung eingeben:`);
    if (answer === null) return;
    if (answer.trim() !== name) {
        showToast("Name stimmt nicht überein – nichts gelöscht", true);
        return;
    }

    deletingCollection = true;
    collectionList.querySelectorAll("button").forEach(b => { b.disabled = true; });
    document.getElementById("deleteProgress").hidden = false;
    try {
        await deleteCollection(id, name, total);
        showToast(`Sammlung „${name}“ gelöscht`);
    } catch (error) {
        showToast(`Löschen abgebrochen: ${error.message} Erneut versuchen, um den Rest zu löschen.`, true);
    } finally {
        deletingCollection = false;
        document.getElementById("deleteProgress").hidden = true;
        await clearPrivateCaches();   // gelöschte Rezepte nicht mehr offline anzeigen
        window.dispatchEvent(new CustomEvent("collections-changed"));
    }
});

window.addEventListener("beforeunload", warnWhileDeleting);
window.addEventListener("collections-changed", () => {
    if (!deletingCollection) loadCollectionList();
});


// ---------- Start ----------

(async function init() {
    const user = await initAuth();

    if (sb && !user.loggedIn) {
        window.location.replace("login.html?next=import.html");
        return;
    }
    document.getElementById("loading").hidden = true;

    if (!sb) {
        document.getElementById("notConfigured").hidden = false;
    } else if (!user.admin) {
        document.getElementById("notAdmin").hidden = false;
    } else {
        document.getElementById("importSection").hidden = false;
        if (typeof initDatasetImport === "function") initDatasetImport();
        loadCollectionList();
    }
})();
