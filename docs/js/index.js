// Übersicht: Rezepte laden, suchen, nach Kategorie filtern

const CATEGORY_ORDER = ["Frühstück", "Vorspeise", "Hauptgericht", "Beilage", "Salat", "Suppe",
    "Dessert", "Gebäck", "Snack", "Getränk", "Sonstiges"];

const recipeList = document.getElementById("recipeList");
const searchInput = document.getElementById("search");
const chipContainer = document.getElementById("categoryChips");
const recipeCount = document.getElementById("recipeCount");
const emptyState = document.getElementById("emptyState");
const emptyMessage = document.getElementById("emptyMessage");

const state = { recipes: [], category: null };

function matches(recipe, query) {
    if (state.category && recipe.category !== state.category) return false;
    if (!query) return true;
    const haystack = [
        recipe.title,
        recipe.description,
        recipe.category,
        ...recipe.tags,
        ...recipe.ingredientNames
    ].join(" ").toLowerCase();
    return query.split(/\s+/).every(word => haystack.includes(word));
}

function renderChips() {
    const categories = CATEGORY_ORDER.filter(c => state.recipes.some(r => r.category === c));
    if (categories.length < 2) {
        chipContainer.hidden = true;
        return;
    }
    chipContainer.hidden = false;
    chipContainer.innerHTML = [null, ...categories].map(c => `
        <button type="button" class="chip${state.category === c ? " active" : ""}" data-category="${escapeHtml(c ?? "")}"
            role="tab" aria-selected="${state.category === c}">${escapeHtml(c ?? "Alle")}</button>
    `).join("");
}

function cardHtml(recipe) {
    const image = recipe.image
        ? `<img src="${escapeHtml(recipe.image)}" alt="" loading="lazy">`
        : `<div class="noImage">${escapeHtml(recipe.title.charAt(0).toUpperCase())}</div>`;

    const totalTime = formatDuration((recipe.prepTimeMinutes || 0) + (recipe.cookTimeMinutes || 0));
    const meta = [totalTime, recipe.servings ? `${recipe.servings} Port.` : null].filter(Boolean);

    return `
        <li class="recipeCard">
            <a href="recipe.html?id=${recipe.id}">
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

function render() {
    const query = searchInput.value.trim().toLowerCase();
    const visible = state.recipes.filter(r => matches(r, query));

    recipeList.innerHTML = visible.map(cardHtml).join("");

    if (visible.length === 0) {
        emptyMessage.textContent = state.recipes.length === 0
            ? "Noch keine Rezepte vorhanden."
            : "Keine passenden Rezepte gefunden.";
        emptyState.hidden = false;
    } else {
        emptyState.hidden = true;
    }
}

chipContainer.addEventListener("click", event => {
    const chip = event.target.closest(".chip");
    if (!chip) return;
    state.category = chip.dataset.category || null;
    renderChips();
    render();
});

searchInput.addEventListener("input", render);

async function load() {
    initAuth();
    try {
        state.recipes = await fetchRecipes();
        const n = state.recipes.length;
        recipeCount.textContent = n === 1 ? "1 Rezept" : `${n} Rezepte`;
        renderChips();
        render();
    } catch (error) {
        recipeCount.textContent = error.message;
    }
}

load();
