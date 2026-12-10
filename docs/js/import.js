// Anmeldung und Import von KI-Importdateien

const importText = document.getElementById("importText");
const importButton = document.getElementById("importButton");
const preview = document.getElementById("preview");
const importErrors = document.getElementById("importErrors");
const importResult = document.getElementById("importResult");

let parsed = null;


// ---------- Anmeldung ----------

document.getElementById("loginForm").addEventListener("submit", async event => {
    event.preventDefault();
    const loginError = document.getElementById("loginError");
    const button = event.submitter;
    loginError.hidden = true;
    if (button) button.disabled = true;

    const { error } = await sb.auth.signInWithPassword({
        email: document.getElementById("email").value.trim(),
        password: document.getElementById("password").value
    });

    if (error) {
        loginError.textContent = /invalid/i.test(error.message)
            ? "E-Mail oder Passwort falsch."
            : toError(error).message;
        loginError.hidden = false;
        if (button) button.disabled = false;
        return;
    }
    window.location.reload();
});

document.getElementById("logoutButton2").addEventListener("click", async () => {
    await sb.auth.signOut();
    window.location.reload();
});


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


// ---------- Start ----------

(async function init() {
    const user = await initAuth();
    document.getElementById("loading").hidden = true;

    if (!sb) {
        document.getElementById("notConfigured").hidden = false;
    } else if (!user.loggedIn) {
        document.getElementById("loginSection").hidden = false;
    } else if (!user.admin) {
        document.getElementById("notAdmin").hidden = false;
    } else {
        document.getElementById("importSection").hidden = false;
    }
})();
