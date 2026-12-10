// Prüft Importdateien gegen import-format/rezept-import.schema.json
// (kleiner Validator für genau die Schema-Regeln, die das Format nutzt)

let importSchema = null;

async function loadImportSchema() {
    if (!importSchema) {
        const response = await fetch("import-format/rezept-import.schema.json");
        importSchema = await response.json();
    }
    return importSchema;
}


// ---------- Häufige Abweichungen der KI tolerieren ----------

const UNIT_ALIASES = {
    "gramm": "g", "gr": "g", "gr.": "g",
    "kilogramm": "kg", "milligramm": "mg",
    "milliliter": "ml", "liter": "l", "zentiliter": "cl",
    "tl.": "TL", "teelöffel": "TL",
    "el.": "EL", "esslöffel": "EL",
    "msp": "Msp.", "messerspitze": "Msp.", "messerspitzen": "Msp.",
    "prisen": "Prise", "tassen": "Tasse", "bunde": "Bund",
    "zehen": "Zehe", "knoblauchzehe": "Zehe", "knoblauchzehen": "Zehe",
    "scheiben": "Scheibe", "dosen": "Dose",
    "packungen": "Packung", "pck": "Packung", "pck.": "Packung", "pkg": "Packung", "päckchen": "Packung",
    "zweige": "Zweig", "blätter": "Blatt",
    "stück": null, "stk": null, "stk.": null, "st.": null, "": null
};

function toNumber(value) {
    const n = Number(String(value).trim().replace(",", "."));
    return Number.isFinite(n) ? n : value;
}

function normalizeImport(data, schema) {
    if (!data || typeof data !== "object" || !Array.isArray(data.recipes)) return data;

    const aliases = { ...UNIT_ALIASES };
    for (const unit of schema.$defs.ingredient.properties.unit.enum) {
        if (unit) aliases[unit.toLowerCase()] = unit;
    }

    for (const recipe of data.recipes) {
        if (!recipe || typeof recipe !== "object") continue;

        if (typeof recipe.title === "string") recipe.title = recipe.title.trim();
        if (typeof recipe.servings === "string") recipe.servings = toNumber(recipe.servings);
        if (Array.isArray(recipe.tags)) {
            recipe.tags = [...new Set(recipe.tags
                .filter(t => typeof t === "string" && t.trim())
                .map(t => t.trim().toLowerCase()))];
        }

        if (!Array.isArray(recipe.ingredients)) continue;
        for (const ing of recipe.ingredients) {
            if (!ing || typeof ing !== "object") continue;
            if (typeof ing.unit === "string") {
                const key = ing.unit.trim().toLowerCase();
                if (key in aliases) ing.unit = aliases[key];
            }
            if (typeof ing.amount === "string") ing.amount = ing.amount.trim() ? toNumber(ing.amount) : null;
            if (ing.amount === 0) ing.amount = null;
        }
    }
    return data;
}


// ---------- Validierung ----------

const TYPE_NAMES = {
    string: "Text", integer: "ganze Zahl", number: "Zahl",
    array: "Liste", object: "Objekt", boolean: "true/false", null: "null"
};

function typeOf(value) {
    if (value === null) return "null";
    if (Array.isArray(value)) return "array";
    if (Number.isInteger(value)) return "integer";
    return typeof value;
}

function typeMatches(value, type) {
    const actual = typeOf(value);
    return actual === type || (type === "number" && actual === "integer");
}

function show(value) {
    return value === null ? "null" : `„${value}“`;
}

function checkNode(value, node, schema, path, errors) {
    if (node.$ref) node = schema.$defs[node.$ref.replace("#/$defs/", "")];

    const types = node.type ? [].concat(node.type) : null;
    if (types && !types.some(t => typeMatches(value, t))) {
        errors.push([path, `muss ${types.map(t => TYPE_NAMES[t]).join(" oder ")} sein`]);
        return;
    }
    if ("const" in node && value !== node.const) {
        errors.push([path, `muss ${show(node.const)} sein`]);
        return;
    }
    if (node.enum && !node.enum.includes(value)) {
        errors.push([path, `${show(value)} ist nicht erlaubt (erlaubt: ${node.enum.map(v => v ?? "null").join(", ")})`]);
        return;
    }

    if (typeof value === "string") {
        if (node.minLength && value.trim().length < node.minLength) errors.push([path, "darf nicht leer sein"]);
        if (node.maxLength && value.length > node.maxLength) errors.push([path, `ist zu lang (höchstens ${node.maxLength} Zeichen)`]);
        if (node.pattern && !new RegExp(node.pattern).test(value)) {
            errors.push([path, node.pattern === "^https?://" ? "muss mit http:// oder https:// beginnen" : "hat ein ungültiges Format"]);
        }
    }

    if (typeof value === "number") {
        if ("minimum" in node && value < node.minimum) errors.push([path, `muss mindestens ${node.minimum} sein`]);
        if ("maximum" in node && value > node.maximum) errors.push([path, `darf höchstens ${node.maximum} sein`]);
        if ("exclusiveMinimum" in node && value <= node.exclusiveMinimum) errors.push([path, `muss größer als ${node.exclusiveMinimum} sein`]);
    }

    if (Array.isArray(value)) {
        if (node.minItems && value.length < node.minItems) errors.push([path, `braucht mindestens ${node.minItems} Eintrag/Einträge`]);
        if (node.maxItems && value.length > node.maxItems) errors.push([path, `hat zu viele Einträge (höchstens ${node.maxItems})`]);
        if (node.uniqueItems && new Set(value.map(v => JSON.stringify(v))).size !== value.length) {
            errors.push([path, "enthält doppelte Einträge"]);
        }
        if (node.items) value.forEach((item, i) => checkNode(item, node.items, schema, [...path, i], errors));
    }

    if (typeOf(value) === "object") {
        for (const key of node.required || []) {
            if (!(key in value)) errors.push([path, `Pflichtfeld „${key}“ fehlt`]);
        }
        for (const [key, child] of Object.entries(value)) {
            if (node.properties?.[key]) {
                checkNode(child, node.properties[key], schema, [...path, key], errors);
            } else if (node.additionalProperties === false) {
                errors.push([path, `unbekanntes Feld „${key}“`]);
            }
        }
    }
}

function describePath(path, data) {
    const labels = { recipes: "Rezept", ingredients: "Zutat", steps: "Schritt", tags: "Tag" };
    const out = [];
    for (let i = 0; i < path.length; i++) {
        const key = path[i];
        const next = path[i + 1];
        if (labels[key] && typeof next === "number") {
            let label = `${labels[key]} ${next + 1}`;
            if (key === "recipes") {
                const title = data?.recipes?.[next]?.title;
                if (typeof title === "string" && title) label += ` („${title}“)`;
            }
            out.push(label);
            i++;
        } else {
            out.push(`„${key}“`);
        }
    }
    return out.length ? out.join(" › ") : "Datei";
}

/** Gibt { ok: true, data } oder { ok: false, errors: [Text, …] } zurück. */
async function validateImport(input) {
    const schema = await loadImportSchema();
    const data = normalizeImport(structuredClone(input), schema);

    const errors = [];
    checkNode(data, schema, schema, [], errors);
    if (errors.length === 0) return { ok: true, data };

    const messages = [...new Set(errors.map(([path, msg]) => `${describePath(path, data)}: ${msg}`))];
    return { ok: false, errors: messages.slice(0, 25) };
}
