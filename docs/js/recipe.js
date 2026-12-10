// Rezeptansicht

const DIFFICULTY_LABEL = { einfach: "Einfach", mittel: "Mittel", schwer: "Schwer" };

const id = getUrlParam("id");
let recipe = null;
let servings = 1;
const doneIngredients = new Set();


// ---------- Darstellung ----------

function renderHero() {
    const hero = document.getElementById("recipeHero");
    if (recipe.image) {
        hero.innerHTML = `<img src="${escapeHtml(recipe.image)}" alt="${escapeHtml(recipe.title)}">`;
        hero.hidden = false;
    } else {
        hero.innerHTML = "";
        hero.hidden = true;
    }
    document.getElementById("removePhotoButton").hidden = !(currentUser.admin && recipe.imagePath);
    document.getElementById("photoButton").textContent = recipe.imagePath ? "Foto ändern" : "Foto hinzufügen";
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
    if (recipe.source) {
        const isUrl = /^https?:\/\//.test(recipe.source);
        const source = isUrl
            ? `<a href="${escapeHtml(recipe.source)}" target="_blank" rel="noopener noreferrer">${escapeHtml(recipe.source)}</a>`
            : escapeHtml(recipe.source);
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
