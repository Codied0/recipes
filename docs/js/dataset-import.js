// Import ganzer Rezept-Datensätze (JSON, JSON Lines, CSV), z. B. das
// "German Recipes Dataset" von Kaggle (chefkoch.de).
// Reine Umwandlungsfunktionen stehen in DatasetImport (testbar ohne Browser),
// die Oberfläche startet über initDatasetImport() aus import.js.

(function () {
    "use strict";

    // ---------- Zielfelder und Zuordnung ----------

    const DATASET_FIELDS = [
        { key: "title", label: "Titel", required: true, guesses: ["name", "title", "titel", "recipe_name", "strmeal"] },
        { key: "ingredients", label: "Zutaten", required: true, guesses: ["ingredients", "zutaten", "ingredient"] },
        { key: "instructions", label: "Anleitung", required: true, guesses: ["instructions", "anleitung", "zubereitung", "directions", "steps", "method", "strinstructions"] },
        { key: "source", label: "Quelle (Link)", guesses: ["url", "link", "source", "source_url"] },
        { key: "externalId", label: "Eindeutige ID", guesses: ["id", "externalid", "external_id", "uid"] },
        { key: "servings", label: "Portionen", guesses: ["servings", "portionen", "portions", "yield"] },
        { key: "category", label: "Kategorie", guesses: ["category", "kategorie", "strcategory"] },
        { key: "description", label: "Beschreibung", guesses: ["description", "beschreibung"] },
        { key: "imageUrl", label: "Bild-URL", guesses: ["image", "image_url", "imageurl", "bild", "img", "strmealthumb"] },
        { key: "tags", label: "Tags", guesses: ["tags", "keywords"] },
        { key: "prepTime", label: "Arbeitszeit Min.", guesses: ["preptime", "prep_time", "arbeitszeit"] },
        { key: "cookTime", label: "Kochzeit Min.", guesses: ["cooktime", "cook_time", "kochzeit"] },
        { key: "difficulty", label: "Schwierigkeit", guesses: ["difficulty", "schwierigkeit", "schwierigkeitsgrad"] }
    ];

    const SAMPLE_SIZE = 50;

    // Vereinigung der Schlüssel aller Datensätze (auch Felder, die nur
    // ein Teil der Datensätze hat, z. B. nach einer teilweisen Ergänzung)
    function collectKeys(records) {
        const keys = new Set();
        for (const record of records) {
            Object.keys(record).forEach(key => keys.add(key));
        }
        return [...keys];
    }

    function looseKey(key) {
        return key.toLowerCase().replace(/[\s_\-.]+/g, "");
    }

    // Ordnet jedem Zielfeld einen Quellschlüssel zu (oder null)
    function guessMapping(keys) {
        const mapping = {};
        for (const field of DATASET_FIELDS) {
            mapping[field.key] = null;
            for (const guess of field.guesses) {
                const hit = keys.find(k => k.toLowerCase() === guess)
                    || keys.find(k => looseKey(k) === looseKey(guess));
                if (hit) {
                    mapping[field.key] = hit;
                    break;
                }
            }
        }
        return mapping;
    }

    // Beispielwert für die Anzeige neben der Zuordnung
    function exampleValue(records, key, max = 70) {
        for (const record of records) {
            const value = record[key];
            if (value == null || value === "" || (Array.isArray(value) && !value.length)) continue;
            const text = typeof value === "string" ? value : JSON.stringify(value);
            return text.length > max ? text.slice(0, max - 1) + "…" : text;
        }
        return "";
    }


    // ---------- Datei einlesen ----------

    function isRecord(value) {
        return value !== null && typeof value === "object" && !Array.isArray(value);
    }

    // Im JSON-Objekt das (größte) Array aus Objekten suchen
    function findRecordArray(data) {
        let best = null;
        for (const value of Object.values(data)) {
            if (Array.isArray(value) && value.some(isRecord) && (!best || value.length > best.length)) best = value;
        }
        return best;
    }

    function parseJsonLines(text) {
        const records = [];
        for (const line of text.split(/\r?\n/)) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            records.push(JSON.parse(trimmed));
        }
        return records;
    }

    // Trennzeichen anhand der ersten Zeile erraten (außerhalb von Anführungszeichen)
    function detectDelimiter(text) {
        const counts = { ",": 0, ";": 0, "\t": 0 };
        let quoted = false;
        for (const c of text) {
            if (c === '"') quoted = !quoted;
            else if (!quoted && c === "\n") break;
            else if (!quoted && c in counts) counts[c]++;
        }
        return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
    }

    // CSV nach RFC 4180: Felder in "…", "" als Anführungszeichen, Zeilenumbrüche in Feldern
    function parseCsvRows(text, delimiter) {
        const rows = [];
        let row = [];
        let field = "";
        let quoted = false;

        for (let i = 0; i < text.length; i++) {
            const c = text[i];
            if (quoted) {
                if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
                else if (c === '"') quoted = false;
                else field += c;
            } else if (c === '"' && field === "") {
                quoted = true;
            } else if (c === delimiter) {
                row.push(field);
                field = "";
            } else if (c === "\n" || c === "\r") {
                if (c === "\r" && text[i + 1] === "\n") i++;
                row.push(field);
                rows.push(row);
                row = [];
                field = "";
            } else {
                field += c;
            }
        }
        if (field !== "" || row.length) {
            row.push(field);
            rows.push(row);
        }
        return rows.filter(r => r.some(cell => cell.trim() !== ""));
    }

    function parseCsv(text) {
        const rows = parseCsvRows(text, detectDelimiter(text));
        if (rows.length < 2) return [];
        const header = rows[0].map((h, i) => h.trim() || `Spalte ${i + 1}`);
        return rows.slice(1).map(row => {
            const record = {};
            header.forEach((key, i) => { record[key] = row[i] ?? ""; });
            return record;
        });
    }

    /** Liest den Dateiinhalt; gibt { records, format } zurück oder wirft einen Fehler mit deutscher Meldung. */
    function parseDatasetText(text, fileName = "") {
        const cleaned = String(text).replace(/^﻿/, "");
        const trimmed = cleaned.trim();
        if (!trimmed) throw new Error("Die Datei ist leer.");

        const isJsonLinesName = /\.(jsonl|ndjson)$/i.test(fileName);
        if (!isJsonLinesName && /^[[{]/.test(trimmed)) {
            try {
                const data = JSON.parse(trimmed);
                if (Array.isArray(data)) return { records: data.filter(isRecord), format: "JSON" };
                if (isRecord(data)) {
                    const array = findRecordArray(data);
                    return { records: array ? array.filter(isRecord) : [data], format: "JSON" };
                }
            } catch (error) {
                if (!trimmed.startsWith("{")) throw new Error("Kein gültiges JSON: " + error.message);
                // sonst: vielleicht JSON Lines (ein Objekt pro Zeile)
            }
        }
        if (isJsonLinesName || trimmed.startsWith("{")) {
            try {
                return { records: parseJsonLines(trimmed).filter(isRecord), format: "JSON Lines" };
            } catch (error) {
                throw new Error("Weder gültiges JSON noch JSON Lines: " + error.message);
            }
        }
        return { records: parseCsv(cleaned), format: "CSV" };
    }


    // ---------- Werte umwandeln ----------

    function asText(value) {
        if (value == null) return "";
        if (typeof value === "string") return value.trim();
        if (typeof value === "number" || typeof value === "boolean") return String(value);
        return "";
    }

    // Liste aus JSON-Array, Python-Liste ("['a', 'b']") oder Zeilen
    function toList(value) {
        if (Array.isArray(value)) return value;
        if (typeof value !== "string") return value == null ? [] : [value];
        const text = value.trim();
        if (text.startsWith("[") && text.endsWith("]")) {
            try {
                const list = JSON.parse(text);
                if (Array.isArray(list)) return list;
            } catch {
                const items = [...text.matchAll(/'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"/g)].map(m => m[1] ?? m[2]);
                if (items.length) return items;
            }
        }
        return text.split(/\r?\n/);
    }

    function pickKey(obj, names) {
        const key = Object.keys(obj).find(k => names.includes(k.toLowerCase()));
        return key ? obj[key] : undefined;
    }

    // Zutat als Objekt ({ name, amount, unit, note }) → über den Parser normalisieren
    function ingredientFromObject(obj) {
        const name = asText(pickKey(obj, ["name", "ingredient", "zutat", "title", "food", "item"]));
        if (!name) return null;
        const amount = asText(pickKey(obj, ["amount", "quantity", "menge", "qty", "anzahl"]));
        const unit = asText(pickKey(obj, ["unit", "einheit", "measure", "measurement"]));
        const note = asText(pickKey(obj, ["note", "notes", "notiz", "comment", "hinweis", "preparation", "zusatz"]));
        const parsed = parseIngredient([amount, unit, name].filter(Boolean).join(" "));
        if (note) parsed.note = [parsed.note, note].filter(Boolean).join(", ").slice(0, 100);
        return parsed;
    }

    function convertIngredients(value) {
        const result = [];
        let group = null;
        for (const item of toList(value)) {
            if (isRecord(item)) {
                const ing = ingredientFromObject(item);
                if (ing) result.push(group ? { group, ...ing } : ing);
                continue;
            }
            const text = asText(item);
            if (!text) continue;
            // Zwischenüberschrift wie "Für den Teig:" → Gruppe der folgenden Zutaten
            if (/^[^\d].{0,58}:$/.test(text)) {
                group = text.slice(0, -1).trim();
                continue;
            }
            const ing = parseIngredient(text);
            if (ing.name) result.push(group ? { group, ...ing } : ing);
        }
        return result;
    }

    function convertSteps(value) {
        if (Array.isArray(value)) {
            return value.flatMap(item => splitSteps(isRecord(item)
                ? asText(pickKey(item, ["text", "step", "instruction", "description", "schritt"]))
                : asText(item)));
        }
        return splitSteps(asText(value));
    }

    function leadingNumber(value) {
        if (typeof value === "number") return value;
        const m = asText(value).replace(",", ".").match(/\d+(?:\.\d+)?/);
        return m ? Number(m[0]) : NaN;
    }

    function toServings(value, fallback) {
        const n = Math.round(leadingNumber(value));
        return Number.isInteger(n) && n >= 1 && n <= 100 ? n : fallback;
    }

    // "PT1H20M", "20 Min.", "1 Std. 30 Min.", 45 → Minuten oder null
    function toMinutes(value) {
        if (typeof value === "number") return value > 0 ? Math.round(value) : null;
        const text = asText(value).toLowerCase();
        if (!text) return null;
        let minutes = 0;
        const iso = text.match(/^p(?:t)?(?:(\d+)h)?(?:(\d+)m)?/);
        if (iso && (iso[1] || iso[2])) {
            minutes = Number(iso[1] || 0) * 60 + Number(iso[2] || 0);
        } else {
            const hours = text.match(/(\d+(?:[.,]\d+)?)\s*(?:h|std|stunde)/);
            const mins = text.match(/(\d+)\s*(?:m|min)/);
            if (hours) minutes += Number(hours[1].replace(",", ".")) * 60;
            if (mins) minutes += Number(mins[1]);
            if (!hours && !mins) minutes = leadingNumber(text);
        }
        minutes = Math.round(minutes);
        return Number.isFinite(minutes) && minutes > 0 ? minutes : null;
    }

    function toCategory(value, categories) {
        const text = asText(value).toLowerCase();
        if (!text) return null;
        return categories.find(c => c && c.toLowerCase() === text) || null;
    }

    function toTags(value) {
        const list = Array.isArray(value) ? value : asText(value).split(/[,;]/);
        const tags = [];
        for (const item of list) {
            const tag = asText(item).toLowerCase().replace(/\s+/g, " ");
            if (tag && tag.length <= 30 && !tags.includes(tag)) tags.push(tag);
            if (tags.length === 10) break;
        }
        return tags;
    }

    // "einfach" | "mittel" | "schwer" (auch "simpel", "normal", "pfiffig" von Chefkoch)
    function toDifficulty(value) {
        const text = asText(value).toLowerCase();
        if (!text) return null;
        if (/^(einfach|simpel|leicht|easy)/.test(text)) return "einfach";
        if (/^(mittel|normal|medium)/.test(text)) return "mittel";
        if (/^(schwer|pfiffig|anspruchsvoll|hard|difficult)/.test(text)) return "schwer";
        return null;
    }

    function toImageUrl(value) {
        const text = asText(value);
        return /^https?:\/\//i.test(text) && text.length <= 2000 ? text : null;
    }

    // Kurzer, stabiler Hash (cyrb53) – für Inhalts-Kennungen ohne eigene ID
    function hashText(text) {
        let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
        for (let i = 0; i < text.length; i++) {
            const ch = text.charCodeAt(i);
            h1 = Math.imul(h1 ^ ch, 2654435761);
            h2 = Math.imul(h2 ^ ch, 1597334677);
        }
        h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
        h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
        return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
    }

    // Inhalt eines Rezepts (Zutaten + Schritte) als Hash: gleicher Inhalt = gleiche Kennung
    function contentKey(recipe) {
        return hashText(JSON.stringify([recipe.ingredients, recipe.steps]));
    }

    /**
     * Wandelt einen Datensatz in ein Rezept im Import-Format um.
     * options: { defaultServings, categories }
     * Gibt { recipe } oder { error } zurück.
     */
    function convertRecord(record, mapping, options = {}) {
        const get = key => (mapping[key] ? record[mapping[key]] : undefined);
        const categories = options.categories || [];

        const title = asText(get("title")).replace(/\s+/g, " ").slice(0, 120).trim();
        if (!title) return { error: "Kein Titel" };

        const ingredients = convertIngredients(get("ingredients"));
        if (!ingredients.length) return { error: "Keine Zutaten" };

        const steps = convertSteps(get("instructions"));
        if (!steps.length) return { error: "Keine Anleitung" };

        const sourceText = asText(get("source"));
        const description = asText(get("description"));

        const recipe = {
            title,
            description: description ? description.slice(0, 500) : null,
            category: toCategory(get("category"), categories),
            tags: toTags(get("tags")),
            servings: toServings(get("servings"), options.defaultServings || 4),
            prepTimeMinutes: toMinutes(get("prepTime")),
            cookTimeMinutes: toMinutes(get("cookTime")),
            difficulty: toDifficulty(get("difficulty")),
            ingredients,
            steps,
            source: sourceText && sourceText.length <= 300 ? sourceText : null,
            imageUrl: toImageUrl(get("imageUrl"))
        };
        // Erkennungsmerkmal für erneute Importe: eigene ID, sonst Quell-Link, sonst Inhalt
        const idText = asText(get("externalId"));
        recipe.externalId = (idText || sourceText || "inhalt:" + contentKey(recipe)).slice(0, 500);
        return { recipe };
    }

    // Zutat für die Vorschau: "500 g Mehl (gesiebt)"
    function formatIngredient(ing) {
        const amount = ing.amount == null ? "" : String(ing.amount).replace(".", ",");
        const main = [amount, ing.unit, ing.name].filter(Boolean).join(" ");
        return ing.note ? `${main} (${ing.note})` : main;
    }

    // Vorschlag für den Namen der Sammlung
    function suggestCollection(records, mapping, fileName) {
        const sample = records.slice(0, SAMPLE_SIZE).map(r => asText(mapping.source ? r[mapping.source] : "")).join(" ");
        if (/chefkoch\.de/i.test(sample)) {
            return { name: "Chefkoch", sourceName: "chefkoch.de", sourceUrl: "https://www.chefkoch.de" };
        }
        const base = fileName.replace(/\.[^.]+$/, "").replace(/[_\-]+/g, " ").trim();
        return { name: (base || "Datensatz").slice(0, 60), sourceName: "", sourceUrl: "" };
    }

    globalThis.DatasetImport = {
        DATASET_FIELDS, collectKeys, guessMapping, exampleValue, parseDatasetText, contentKey,
        convertRecord, convertIngredients, convertSteps, formatIngredient, suggestCollection
    };


    // ======================================================================
    // Oberfläche
    // ======================================================================

    if (typeof document === "undefined") return;

    const BATCH_SIZE = 100;
    const YIELD_EVERY = 500;
    const $ = id => document.getElementById(id);

    const ui = {
        state: "idle",          // idle | importing
        fileName: "",
        records: [],
        keys: [],
        valid: [],
        cancelled: false,
        collectionsLoaded: false
    };

    const pause = () => new Promise(resolve => setTimeout(resolve));

    function setMessage(el, html, className) {
        el.className = className;
        el.innerHTML = html;
        el.hidden = !html;
    }

    function isAuthError(error) {
        return error && (error.status === 401 || error.code === "42501" || error.code === "PGRST301"
            || /jwt|not authenticated|nicht angemeldet/i.test(error.message || ""));
    }


    // ---------- Datei ----------

    async function onFileChosen(event) {
        const file = event.target.files[0];
        event.target.value = "";
        if (!file) return;

        const info = $("datasetInfo");
        setMessage(info, "Lese Datei …", "preview");
        $("datasetOptions").hidden = true;
        resetPreview();

        try {
            await pause();
            const { records, format } = parseDatasetText(await file.text(), file.name);
            if (!records.length) throw new Error("Keine Datensätze gefunden.");

            ui.fileName = file.name;
            ui.records = records;
            ui.keys = collectKeys(records);

            setMessage(info, `<strong>${records.length.toLocaleString("de-DE")} Datensätze gefunden</strong> (${escapeHtml(format)}, ${escapeHtml(file.name)})`, "preview ok");
            renderMapping();
            prefillCollection();
            await loadCollections();
            $("datasetOptions").hidden = false;
        } catch (error) {
            ui.records = [];
            setMessage(info, escapeHtml(error.message), "preview bad");
        }
    }


    // ---------- Zuordnung ----------

    function renderMapping() {
        const mapping = guessMapping(ui.keys);
        const options = key => [`<option value="">– nicht verwenden –</option>`]
            .concat(ui.keys.map(k => `<option value="${escapeHtml(k)}"${k === mapping[key] ? " selected" : ""}>${escapeHtml(k)}</option>`))
            .join("");

        $("mappingGrid").innerHTML = DATASET_FIELDS.map(field => `
            <div class="mappingRow">
                <label for="map-${field.key}">${escapeHtml(field.label)}${field.required ? " *" : ""}</label>
                <select id="map-${field.key}" data-field="${field.key}">${options(field.key)}</select>
                <small class="mappingExample muted" id="example-${field.key}"></small>
            </div>
        `).join("");

        DATASET_FIELDS.forEach(field => updateExample(field.key));
    }

    function updateExample(fieldKey) {
        const source = $(`map-${fieldKey}`).value;
        $(`example-${fieldKey}`).textContent = source ? exampleValue(ui.records, source) || "(leer)" : "";
    }

    function currentMapping() {
        const mapping = {};
        DATASET_FIELDS.forEach(field => { mapping[field.key] = $(`map-${field.key}`).value || null; });
        return mapping;
    }


    // ---------- Sammlung ----------

    function prefillCollection() {
        const suggestion = suggestCollection(ui.records, currentMapping(), ui.fileName);
        $("collectionName").value = suggestion.name;
        $("collectionSourceName").value = suggestion.sourceName;
        $("collectionSourceUrl").value = suggestion.sourceUrl;
        $("collectionPublic").checked = false;
    }

    async function loadCollections(force = false) {
        if ((ui.collectionsLoaded && !force) || !sb) return;
        const select = $("collectionSelect");
        const { data, error } = await sb.from("collections").select("id,name,is_public").order("name");
        if (error) return;   // Tabelle fehlt o. Ä.: nur "Neue Sammlung" anbieten
        ui.collectionsLoaded = true;
        const previous = select.value;
        select.querySelectorAll("option:not([value='new'])").forEach(o => o.remove());
        for (const c of data) {
            const option = document.createElement("option");
            option.value = String(c.id);
            option.textContent = `${c.name}${c.is_public ? " (öffentlich)" : ""}`;
            select.appendChild(option);
        }
        select.value = [...select.options].some(o => o.value === previous) ? previous : "new";
        onCollectionChange();
    }

    function onCollectionChange() {
        $("newCollection").hidden = $("collectionSelect").value !== "new";
    }

    // Prüft die Angaben zur neuen Sammlung; gibt Fehlermeldung oder null zurück
    function collectionProblem() {
        if ($("collectionSelect").value !== "new") return null;
        const name = $("collectionName").value.trim();
        const url = $("collectionSourceUrl").value.trim();
        if (!name) return "Bitte einen Namen für die Sammlung angeben.";
        if (name.length > 60) return "Der Name der Sammlung darf höchstens 60 Zeichen haben.";
        if (url && !/^https?:\/\//i.test(url)) return "Die Quell-URL muss mit http:// oder https:// beginnen.";
        return null;
    }

    async function ensureCollection() {
        const value = $("collectionSelect").value;
        if (value !== "new") return { id: Number(value), name: $("collectionSelect").selectedOptions[0].textContent };

        const row = {
            name: $("collectionName").value.trim(),
            source_name: $("collectionSourceName").value.trim().slice(0, 100) || null,
            source_url: $("collectionSourceUrl").value.trim() || null,
            license_note: $("collectionLicense").value.trim().slice(0, 500) || null,
            is_public: $("collectionPublic").checked
        };
        const { data, error } = await sb.from("collections").insert(row).select("id,name").single();
        if (error) throw error;

        // Neue Sammlung auswählbar machen, falls ein zweiter Import folgt
        const option = document.createElement("option");
        option.value = String(data.id);
        option.textContent = data.name;
        $("collectionSelect").appendChild(option);
        $("collectionSelect").value = String(data.id);
        onCollectionChange();
        window.dispatchEvent(new CustomEvent("collections-changed"));
        return data;
    }


    // ---------- Vorschau ----------

    function resetPreview() {
        ui.valid = [];
        $("datasetPreview").hidden = true;
        $("startImport").disabled = true;
    }

    async function buildPreview() {
        const mapping = currentMapping();
        const missing = DATASET_FIELDS.filter(f => f.required && !mapping[f.key]).map(f => f.label);
        const out = $("datasetPreview");
        if (missing.length) {
            setMessage(out, `Bitte zuordnen: ${escapeHtml(missing.join(", "))}`, "preview bad");
            return;
        }

        const button = $("previewButton");
        button.disabled = true;
        resetPreview();

        const schema = await loadImportSchema();
        const options = {
            defaultServings: toServings($("defaultServings").value, 4),
            categories: schema.$defs.recipe.properties.category.enum.filter(Boolean)
        };

        const valid = [];
        const skipped = [];
        const idContent = new Map();  // externalId -> Inhalts-Hash
        let duplicates = 0;
        let conflicts = 0;
        const total = ui.records.length;
        for (let i = 0; i < total; i++) {
            if (i % YIELD_EVERY === 0) {
                setMessage(out, `Wandle um … ${i.toLocaleString("de-DE")} von ${total.toLocaleString("de-DE")}`, "preview");
                await pause();
            }
            const { recipe, error } = convertRecord(ui.records[i], mapping, options);
            if (error) {
                skipped.push({ index: i, title: asText(ui.records[i][mapping.title]), reason: error });
                continue;
            }
            const result = await validateImport({ format: "rezeptmanager", version: 1, recipes: [recipe] });
            if (!result.ok) {
                skipped.push({ index: i, title: recipe.title, reason: result.errors[0] });
                continue;
            }
            // Gleiche ID: gleicher Inhalt = Duplikat (überspringen), anderer Inhalt = Konflikt
            const ready = result.data.recipes[0];
            const key = contentKey(ready);
            const seenKey = idContent.get(ready.externalId);
            if (seenKey === key) {
                duplicates++;
                continue;
            }
            if (seenKey !== undefined) conflicts++;
            else idContent.set(ready.externalId, key);
            valid.push(ready);
        }

        ui.valid = valid;
        renderPreview(valid, skipped, duplicates, conflicts);
        button.disabled = false;
        $("startImport").disabled = valid.length === 0;
    }

    function renderPreview(valid, skipped, duplicates = 0, conflicts = 0) {
        const samples = valid.slice(0, 3).map(r => `
            <li>
                <strong>${escapeHtml(r.title)}</strong>
                <ul>${r.ingredients.slice(0, 4).map(i => `<li>${escapeHtml(formatIngredient(i))}</li>`).join("")}</ul>
                <span class="muted">${r.ingredients.length} Zutaten · ${r.steps.length} ${r.steps.length === 1 ? "Schritt" : "Schritte"}</span>
            </li>
        `).join("");

        const reasons = skipped.slice(0, 5).map(s =>
            `<li>Nr. ${s.index + 1}${s.title ? ` („${escapeHtml(s.title)}“)` : ""}: ${escapeHtml(s.reason)}</li>`).join("");

        setMessage($("datasetPreview"), `
            <strong>${valid.length.toLocaleString("de-DE")} Rezepte bereit, ${skipped.length.toLocaleString("de-DE")} übersprungen</strong>
            ${duplicates ? `<p>${duplicates.toLocaleString("de-DE")} doppelte Rezepte (gleiche ID und gleicher Inhalt) werden nur einmal importiert.</p>` : ""}
            ${conflicts ? `<p class="datasetWarning">Achtung: ${conflicts.toLocaleString("de-DE")} Rezepte haben dieselbe ID oder denselben Quell-Link wie ein anderes Rezept mit anderem Inhalt und würden es überschreiben. Setze „Quelle (Link)“ und „Eindeutige ID“ auf „nicht verwenden“, dann wird der Inhalt als Kennung genommen.</p>` : ""}
            ${samples ? `<ul class="datasetSamples">${samples}</ul>` : ""}
            ${reasons ? `<p class="datasetSkipTitle">Beispiele für übersprungene Datensätze:</p><ul>${reasons}</ul>` : ""}
        `, valid.length ? "preview ok" : "preview bad");
    }


    // ---------- Import ----------

    function setImporting(active) {
        ui.state = active ? "importing" : "idle";
        $("datasetOptions").querySelectorAll("input, select, textarea, button").forEach(el => { el.disabled = active; });
        $("datasetFile").disabled = active;
        $("importProgress").hidden = !active;
        $("cancelImport").disabled = false;
        if (!active) $("startImport").disabled = ui.valid.length === 0;
    }

    function updateProgress(done, total, imported, failed) {
        $("progressBar").max = total;
        $("progressBar").value = done;
        $("progressText").textContent =
            `${imported.toLocaleString("de-DE")} von ${total.toLocaleString("de-DE")} importiert, ${failed} Fehler`;
    }

    async function uploadBatch(recipes, collectionId) {
        return sb.rpc("import_recipes", {
            payload: { format: "rezeptmanager", version: 1, recipes },
            replace_existing: true,
            target_collection: collectionId
        });
    }

    // Lädt alle gültigen Rezepte hoch; gibt eine Zusammenfassung zurück
    async function runUpload(collectionId) {
        const recipes = ui.valid;
        const summary = { created: 0, updated: 0, failures: [], stoppedReason: null };
        const total = recipes.length;
        let done = 0;
        const count = rows => rows.forEach(r => { if (r.import_action === "updated") summary.updated++; else summary.created++; });

        for (let start = 0; start < total; start += BATCH_SIZE) {
            if (ui.cancelled) {
                summary.stoppedReason = "Import abgebrochen.";
                break;
            }
            const batch = recipes.slice(start, start + BATCH_SIZE);
            const { data, error } = await uploadBatch(batch, collectionId);

            if (!error) {
                count(data || []);
            } else if (isAuthError(error)) {
                summary.stoppedReason = "Die Anmeldung ist abgelaufen. Bitte neu anmelden und den Import erneut starten – bereits importierte Rezepte werden dabei aktualisiert, nicht doppelt angelegt.";
                break;
            } else {
                // Einzeln wiederholen, um das fehlerhafte Rezept zu finden
                for (const recipe of batch) {
                    const single = await uploadBatch([recipe], collectionId);
                    if (!single.error) {
                        count(single.data || []);
                    } else if (isAuthError(single.error)) {
                        summary.stoppedReason = "Die Anmeldung ist abgelaufen. Bitte neu anmelden und den Import erneut starten.";
                        break;
                    } else {
                        summary.failures.push({ title: recipe.title, message: toError(single.error).message });
                    }
                }
                if (summary.stoppedReason) break;
            }

            done += batch.length;
            updateProgress(done, total, summary.created + summary.updated, summary.failures.length);
        }
        return summary;
    }

    function renderSummary(summary, collection) {
        const imported = summary.created + summary.updated;
        const failures = summary.failures.slice(0, 20).map(f =>
            `<li>${escapeHtml(f.title)}: ${escapeHtml(f.message)}</li>`).join("");
        const more = summary.failures.length > 20 ? `<p>… und ${summary.failures.length - 20} weitere.</p>` : "";

        setMessage($("datasetResult"), `
            <h2>${summary.stoppedReason ? "Import beendet" : "Fertig 🎉"}</h2>
            ${summary.stoppedReason ? `<p class="error">${escapeHtml(summary.stoppedReason)}</p>` : ""}
            <p>${imported.toLocaleString("de-DE")} Rezepte importiert (${summary.created.toLocaleString("de-DE")} neu, ${summary.updated.toLocaleString("de-DE")} aktualisiert), ${summary.failures.length} Fehler.</p>
            ${failures ? `<div class="error"><strong>Nicht importiert:</strong><ul>${failures}</ul>${more}</div>` : ""}
            <a href="index.html#sammlung-${encodeURIComponent(collection.id)}" class="button primary block">Sammlung „${escapeHtml(collection.name)}“ ansehen</a>
        `, "panel datasetResult");
    }

    function warnBeforeLeave(event) {
        if (ui.state !== "importing") return;
        event.preventDefault();
        event.returnValue = "";
    }

    async function startImport() {
        const problem = collectionProblem();
        if (problem) {
            showToast(problem, true);
            return;
        }
        if (!ui.valid.length) return;

        const target = $("collectionSelect").value === "new"
            ? `die neue Sammlung „${$("collectionName").value.trim()}“`
            : `die Sammlung „${$("collectionSelect").selectedOptions[0].textContent}“`;
        if (!confirm(`${ui.valid.length.toLocaleString("de-DE")} Rezepte in ${target} importieren?\n\nVorhandene Rezepte aus derselben Quelle werden aktualisiert.`)) return;

        ui.cancelled = false;
        $("datasetResult").hidden = true;
        setImporting(true);
        updateProgress(0, ui.valid.length, 0, 0);

        try {
            const collection = await ensureCollection();
            const summary = await runUpload(collection.id);
            renderSummary(summary, collection);
            $("datasetResult").scrollIntoView({ behavior: "smooth", block: "start" });
        } catch (error) {
            const message = isAuthError(error)
                ? "Die Anmeldung ist abgelaufen. Bitte neu anmelden."
                : toError(error).message;
            setMessage($("datasetResult"), `<p class="error">${escapeHtml(message)}</p>`, "panel datasetResult");
        } finally {
            setImporting(false);
        }
    }


    // ---------- Start ----------

    function initDatasetImport() {
        if (!$("datasetPanel") || initDatasetImport.done) return;
        initDatasetImport.done = true;

        $("datasetFile").addEventListener("change", onFileChosen);
        $("mappingGrid").addEventListener("change", event => {
            const field = event.target.dataset?.field;
            if (field) updateExample(field);
            resetPreview();
        });
        $("defaultServings").addEventListener("input", resetPreview);
        $("collectionSelect").addEventListener("change", onCollectionChange);
        $("previewButton").addEventListener("click", () => {
            buildPreview().catch(error => {
                setMessage($("datasetPreview"), escapeHtml(error.message), "preview bad");
                $("previewButton").disabled = false;
            });
        });
        $("startImport").addEventListener("click", startImport);
        $("cancelImport").addEventListener("click", () => {
            ui.cancelled = true;
            $("cancelImport").disabled = true;
            $("progressText").textContent += " – wird nach dem aktuellen Paket abgebrochen …";
        });
        window.addEventListener("beforeunload", warnBeforeLeave);
        // z. B. nach dem Löschen einer Sammlung
        window.addEventListener("collections-changed", () => {
            if (ui.state !== "importing") loadCollections(true);
        });
    }

    globalThis.initDatasetImport = initDatasetImport;
})();
