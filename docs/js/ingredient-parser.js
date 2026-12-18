// Zerlegt Zutatenzeilen ("500 g Mehl, gesiebt") und Anleitungstexte in das Import-Format.
// Stellt die globalen Funktionen parseIngredient(text) und splitSteps(text) bereit.
// Nutzt UNIT_ALIASES aus validate.js, falls vorhanden.

(function () {
    "use strict";

    const NAME_MAX = 100;
    const NOTE_MAX = 100;

    // Erlaubte Einheiten – genau die Liste aus dem Schema
    const ALLOWED_UNITS = ["g", "kg", "mg", "ml", "cl", "l", "TL", "EL", "Msp.", "Prise", "Tasse",
        "Bund", "Zehe", "Scheibe", "Dose", "Packung", "Becher", "Handvoll", "Zweig", "Blatt"];

    // Zusätzliche Schreibweisen (Schlüssel ohne Punkt am Ende, klein geschrieben)
    const EXTRA_UNIT_ALIASES = {
        "pkt": "Packung", "päckchen": "Packung", "pck": "Packung", "pack": "Packung", "pkg": "Packung",
        "packung": "Packung", "packungen": "Packung", "packg": "Packung",
        "liter": "l", "ltr": "l",
        "gramm": "g", "gr": "g",
        "kilo": "kg", "kilogramm": "kg",
        "milliliter": "ml", "zentiliter": "cl",
        "teelöffel": "TL", "tl": "TL", "el": "EL", "esslöffel": "EL",
        "msp": "Msp.", "messerspitze": "Msp.", "messerspitzen": "Msp.",
        "prise": "Prise", "prisen": "Prise",
        "tasse": "Tasse", "tassen": "Tasse",
        "becher": "Becher",
        "dose": "Dose", "dosen": "Dose",
        "bund": "Bund", "bunde": "Bund", "bd": "Bund",
        "zehe": "Zehe", "zehen": "Zehe",
        "scheibe": "Scheibe", "scheiben": "Scheibe",
        "handvoll": "Handvoll",
        "zweig": "Zweig", "zweige": "Zweig",
        "blatt": "Blatt", "blätter": "Blatt",
        // "Stück" wird einfach weggelassen
        "stück": null, "stk": null, "st": null, "stck": null
    };

    // Zusammengesetzte Wörter lieber als Zutat behalten ("2 Knoblauchzehen")
    const NOT_UNITS = ["knoblauchzehe", "knoblauchzehen", ""];

    // Mengenwörter, die keine erlaubte Einheit sind: kommen vor den Namen
    const COUNT_WORDS = {};
    [
        ["Stange", "Stangen"], ["Glas", "Gläser"], ["Spritzer", "Spritzer"], ["Schuss", "Schuss"],
        ["Tropfen", "Tropfen"], ["Knolle", "Knollen"], ["Kopf", "Köpfe"], ["Stiel", "Stiele"],
        ["Würfel", "Würfel"], ["Tafel", "Tafeln"], ["Rolle", "Rollen"], ["Beutel", "Beutel"],
        ["Flasche", "Flaschen"], ["Kugel", "Kugeln"], ["Portion", "Portionen"], ["Schale", "Schalen"],
        ["Stängel", "Stängel"], ["Ecke", "Ecken"], ["Paket", "Pakete"], ["Tüte", "Tüten"],
        ["Netz", "Netze"], ["Riegel", "Riegel"], ["Schachtel", "Schachteln"], ["Laib", "Laibe"],
        ["Streifen", "Streifen"], ["Gläschen", "Gläschen"], ["Kästchen", "Kästchen"], ["Zweiglein", "Zweiglein"],
        ["Stiel", "Stiele"], ["Spalte", "Spalten"], ["Kapsel", "Kapseln"], ["Blättchen", "Blättchen"]
    ].forEach(([singular, plural]) => {
        COUNT_WORDS[singular.toLowerCase()] = [singular, plural];
        COUNT_WORDS[plural.toLowerCase()] = [singular, plural];
    });

    // Größenangaben vor der Einheit → Notiz
    const SIZE_WORDS = [
        [/^(?:kl\.?|klein(?:e|er|es|en)?)$/i, "klein"],
        [/^(?:gr\.?|gro(?:ß|ss)(?:e|er|es|en)?)$/i, "groß"],
        [/^(?:m\.?-?gro(?:ß|ss)(?:e|er|es|en)?|mittelgro(?:ß|ss)(?:e|er|es|en)?|mittelgr\.?|mittl\.?|mittlere?[nrs]?)$/i, "mittelgroß"],
        [/^dick(?:e|er|es|en)?$/i, "dick"],
        [/^dünn(?:e|er|es|en)?$/i, "dünn"],
        [/^gehäuft(?:e|er|es|en)?$/i, "gehäuft"],
        [/^gestr(?:\.|ichen(?:e|er|es|en)?)$/i, "gestrichen"],
        [/^knapp(?:e|er|es|en)?$/i, "knapp"],
        [/^gut(?:e|er|es|en)?$/i, "gut"]
    ];

    // Vage Angaben am Anfang → keine Menge, nur Notiz
    const VAGUE_PREFIXES = [
        [/^(?:n\.\s*b\.?|nach\s+belieben)(?=[\s,]|$)/i, "nach Belieben"],
        [/^(?:n\.\s*bed\.?|nach\s+bedarf)(?=[\s,]|$)/i, "nach Bedarf"],
        [/^nach\s+geschmack(?=[\s,]|$)/i, "nach Geschmack"],
        [/^(?:evtl\.?|eventuell|ggf\.?|gegebenenfalls|optional)(?=[\s,]|$)/i, "optional"],
        [/^(?:ein\s+)?wenig(?=[\s,]|$)/i, "wenig"],
        [/^etwas(?=[\s,]|$)/i, "etwas"],
        [/^einige(?=[\s,]|$)/i, "einige"],
        [/^ein\s+paar(?=[\s,]|$)/i, "ein paar"],
        [/^reichlich(?=[\s,]|$)/i, "reichlich"],
        [/^(?:ca\.?|circa|zirka|etwa|ungefähr|ungef\.)(?=[\s,]|$|\d)/i, "ca."]
    ];

    // Abkürzungen in Zusätzen ausschreiben
    const QUALIFIERS = { "gestr.": "gestrichen", "geh.": "gehäuft", "n. b.": "nach Belieben", "n.b.": "nach Belieben" };


    // ---------- Einheiten ----------

    let unitTable = null;

    function getUnitTable() {
        if (unitTable) return unitTable;
        const shared = typeof UNIT_ALIASES === "object" && UNIT_ALIASES ? UNIT_ALIASES : {};
        unitTable = {};
        for (const [key, value] of Object.entries(shared)) {
            unitTable[key.replace(/\.+$/, "")] = value;
        }
        Object.assign(unitTable, EXTRA_UNIT_ALIASES);
        for (const unit of ALLOWED_UNITS) unitTable[unit.toLowerCase().replace(/\.+$/, "")] = unit;
        for (const key of NOT_UNITS) delete unitTable[key];
        return unitTable;
    }

    // "Prise(n)" → "prise", "Pck." → "pck", "Stange/n" → "stange"
    function normalizeToken(token) {
        return token.toLowerCase()
            .replace(/\((?:n|en|e|s|er|nen)\)$/, "")
            .replace(/\/(?:n|en|e|s|er)$/, "")
            .replace(/\.+$/, "");
    }

    function lookupUnit(token) {
        const key = normalizeToken(token);
        const table = getUnitTable();
        if (key in table) return { kind: "unit", unit: table[key] };
        if (key in COUNT_WORDS) return { kind: "count", forms: COUNT_WORDS[key] };
        if (key === "pfund" || key === "pfd") return { kind: "pound" };
        return null;
    }

    function sizeWordOf(token) {
        for (const [pattern, label] of SIZE_WORDS) {
            if (pattern.test(token)) return label;
        }
        return null;
    }


    // ---------- Mengen ----------

    const FRACTION_CHARS = {
        "½": 1 / 2, "¼": 1 / 4, "¾": 3 / 4, "⅓": 1 / 3, "⅔": 2 / 3,
        "⅛": 1 / 8, "⅜": 3 / 8, "⅝": 5 / 8, "⅞": 7 / 8, "⅕": 1 / 5
    };
    const FRAC = "[½¼¾⅓⅔⅛⅜⅝⅞⅕]";
    const NUMBER = `(?:\\d+\\s*${FRAC}|\\d+\\s+\\d+\\s*\\/\\s*\\d+|\\d+\\s*\\/\\s*\\d+|${FRAC}|[1-9]\\d{0,2}(?:\\.\\d{3})+(?![\\d,])|\\d+(?:[.,]\\d+)?)`;
    const AMOUNT_RE = new RegExp(`^(${NUMBER})(?:(?:\\s*[-–—]\\s*|\\s+bis\\s+)(${NUMBER}))?`, "i");

    function toAmount(text) {
        const str = text.replace(/\s+/g, " ").trim();
        let value;
        let m;
        if ((m = str.match(new RegExp(`^(\\d+)\\s*(${FRAC})$`)))) {
            value = Number(m[1]) + FRACTION_CHARS[m[2]];
        } else if ((m = str.match(/^(\d+) (\d+)\s*\/\s*(\d+)$/))) {
            value = Number(m[3]) ? Number(m[1]) + Number(m[2]) / Number(m[3]) : NaN;
        } else if ((m = str.match(/^(\d+)\s*\/\s*(\d+)$/))) {
            value = Number(m[2]) ? Number(m[1]) / Number(m[2]) : NaN;
        } else if (str in FRACTION_CHARS) {
            value = FRACTION_CHARS[str];
        } else if (/^[1-9]\d{0,2}(?:\.\d{3})+$/.test(str)) {
            value = Number(str.replace(/\./g, ""));   // Tausenderpunkt: "1.500"
        } else {
            value = Number(str.replace(",", "."));
        }
        if (!Number.isFinite(value) || value <= 0) return null;
        return Math.round(value * 1000) / 1000;
    }

    // Liest "2", "1 ½", "2-3", "2 bis 3" am Anfang; gibt { value, upper, range, rest } zurück
    function readAmount(text) {
        const m = text.match(AMOUNT_RE);
        if (!m) return null;
        // "3er-Pack" o. Ä. nicht als Menge lesen
        if (/^[a-zäöü]{1,2}\b-/i.test(text.slice(m[0].length))) return null;

        const value = toAmount(m[1]);
        const upper = m[2] ? toAmount(m[2]) : null;
        const rest = text.slice(m[0].length).trim();
        if (value === null) return { value: null, upper: null, range: null, rest };
        if (upper === null) return { value, upper: value, range: null, rest };

        const clean = s => s.replace(/\s+/g, " ").trim();
        return { value: Math.min(value, upper), upper: Math.max(value, upper), range: `${clean(m[1])}–${clean(m[2])}`, rest };
    }


    // ---------- Text-Hilfen ----------

    function cleanText(text) {
        return String(text ?? "")
            .replace(/[   \t]/g, " ")
            .replace(/\s+/g, " ")
            .replace(/^[\s\-–•*·]+/, "")
            .trim();
    }

    // "Zwiebel(n)" → "Zwiebel" bzw. "Zwiebeln", "Ei(er)" → "Ei" bzw. "Eier"
    function applyPlural(text, plural) {
        return text.replace(/(\p{L})(?:\((n|en|s|e|er|nen)\)|\/(n|en|s|e|er))(?!\p{L})/gu,
            (all, letter, a, b) => plural ? letter + (a || b) : letter);
    }

    // Trennt am ersten Komma außerhalb von Klammern
    function splitAtComma(text) {
        let depth = 0;
        for (let i = 0; i < text.length; i++) {
            const c = text[i];
            if (c === "(") depth++;
            else if (c === ")") depth = Math.max(0, depth - 1);
            else if (c === "," && depth === 0) return [text.slice(0, i), text.slice(i + 1)];
        }
        return [text, ""];
    }

    function tidy(text) {
        return text.replace(/\s+/g, " ").replace(/^[\s,;:]+|[\s,;:]+$/g, "").trim();
    }

    function expandQualifier(word) {
        return QUALIFIERS[word.toLowerCase()] || word;
    }

    // Steht hinter der Einheit noch eine echte Zutat?
    function hasName(rest) {
        return tidy(splitAtComma(rest)[0]).length > 0;
    }

    function cut(text, max) {
        return text.length > max ? text.slice(0, max - 1).trimEnd() + "…" : text;
    }


    // ---------- Zutat zerlegen ----------

    function takeVaguePrefixes(rest, notes) {
        for (let round = 0; round < 4; round++) {
            const hit = VAGUE_PREFIXES.find(([pattern]) => pattern.test(rest));
            if (!hit) break;
            const m = rest.match(hit[0]);
            if (!notes.includes(hit[1])) notes.push(hit[1]);
            rest = rest.slice(m[0].length).replace(/^[\s,:]+/, "");
        }
        return rest;
    }

    // Erstes Wort (ohne Komma) und ob direkt danach ein Komma folgt
    function firstToken(rest) {
        const m = rest.match(/^([^\s,]+)(\s*,)?\s*/);
        if (!m) return null;
        return { token: m[1], comma: Boolean(m[2]), after: rest.slice(m[0].length) };
    }

    // "1 EL, gehäuft Paprikapulver" → Zusatz "gehäuft"
    function takeCommaQualifier(next, notes) {
        if (!next.comma) return next.after;
        const m = next.after.match(/^([a-zäöüß][^\s,]*)\s+(?=\S)/);
        if (!m) return next.after;
        notes.push(expandQualifier(m[1]));
        return next.after.slice(m[0].length);
    }

    // Größen und Einheit hinter der Menge lesen
    function takeUnit(state) {
        for (let round = 0; round < 3; round++) {
            const next = firstToken(state.rest);
            if (!next) return;

            const size = sizeWordOf(next.token);
            // "gr." ist bei großen Mengen Gramm ("100 gr. Mehl"), sonst "groß"
            const isGram = /^gr\.?$/i.test(next.token) && state.amount > 6
                && !lookupUnit(firstToken(next.after)?.token || "");
            if (size && !isGram && hasName(next.after)) {
                state.notes.push(size);
                state.rest = next.after;
                continue;
            }

            const info = lookupUnit(next.token);
            if (!info) return;

            const extraNotes = [];
            const rest = takeCommaQualifier(next, extraNotes);
            if (!hasName(rest)) return;   // "1 Becher" allein: Wort bleibt der Name

            state.notes.push(...extraNotes);
            state.rest = rest;
            if (info.kind === "unit") {
                state.unit = info.unit;
            } else if (info.kind === "pound") {
                state.unit = "g";
                state.amount = Math.round(state.amount * 500 * 1000) / 1000;
                state.upper = state.upper * 500;
            } else {
                state.prefix = info.forms[state.upper > 1 ? 1 : 0];
            }
            return;
        }
    }

    function parseIngredient(text) {
        const original = cleanText(text);
        const state = { amount: null, upper: null, unit: null, prefix: "", notes: [], rest: original };

        state.rest = takeVaguePrefixes(state.rest, state.notes);

        const amount = readAmount(state.rest);
        if (amount) {
            state.amount = amount.value;
            state.upper = amount.upper;
            if (amount.range) state.notes.push(amount.range);
            state.rest = amount.rest;
            if (state.amount !== null) takeUnit(state);
        }

        // Name und Zusatz trennen
        let [name, note] = splitAtComma(state.rest);
        name = tidy(name);
        note = tidy(note);

        // "Mehl (Type 405)" → Klammer am Ende in die Notiz
        const bracket = name.match(/\s+\(([^()]*)\)$/);
        if (bracket && name.length > bracket[0].length) {
            name = tidy(name.slice(0, -bracket[0].length));
            note = [tidy(bracket[1]), note].filter(Boolean).join(", ");
        }

        const plural = state.upper !== null && state.upper > 1;
        name = applyPlural(tidy(`${state.prefix} ${name}`), plural);
        note = applyPlural(note, plural);
        if (/^(?:n\.\s*b\.?|nach belieben)$/i.test(note)) note = "nach Belieben";

        if (!name) name = applyPlural(original, plural) || "Zutat";

        const notes = [...state.notes, note].filter(Boolean);
        let noteText = notes.join(", ").replace(/^ca\., (?=\d)/, "ca. ").replace(/, ca\., (?=\d)/, ", ca. ");

        // Zu lange Namen kürzen; Rest in die Notiz, wenn Platz ist
        if (name.length > NAME_MAX) {
            const space = name.lastIndexOf(" ", NAME_MAX);
            const at = space > NAME_MAX / 2 ? space : NAME_MAX;
            const overflow = name.slice(at).trim();
            name = name.slice(0, at).trim();
            const combined = [overflow, noteText].filter(Boolean).join(", ");
            if (combined.length <= NOTE_MAX) noteText = combined;
        }

        return {
            amount: state.amount,
            unit: state.amount === null ? null : state.unit,
            name: cut(name, NAME_MAX),
            note: noteText ? cut(noteText, NOTE_MAX) : null
        };
    }


    // ---------- Anleitung in Schritte teilen ----------

    const STEP_SHORT = 400;     // so kurze Absätze bleiben ein Schritt
    const STEP_CHUNK = 350;     // Zielgröße beim Zusammenfassen von Sätzen
    const STEP_MAX = 1000;      // Höchstlänge laut Schema

    const ABBREVIATIONS = new Set([
        "ca", "min", "std", "sek", "bzw", "evtl", "ggf", "ggfs", "usw", "etc", "el", "tl", "pck", "pkt",
        "msp", "stk", "gr", "mind", "max", "inkl", "vgl", "nr", "bspw", "zzgl", "geh", "gestr", "kl",
        "mittl", "temp", "sog", "ungef", "evt", "zb", "ua", "dh", "od", "pfd", "tel", "gew"
    ]);
    // Nach diesen Wörtern nur nicht trennen, wenn eine Zahl folgt
    const BEFORE_NUMBER = new Set(["grad", "°c", "°", "c", "stufe", "ca"]);

    // Ist der Punkt an Stelle "dot" ein Satzende?
    function isSentenceEnd(text, dot, nextChar) {
        const before = text.slice(0, dot).match(/(\S+)$/);
        const word = (before ? before[1] : "").toLowerCase().replace(/^[("„]+/, "");
        if (text[dot] !== ".") return true;                 // ! und ? beenden immer
        if (/^\p{L}$/u.test(word)) return false;           // z. B. / u. a. / d. h.
        if (/^\d+$/.test(word)) return !/\d/.test(nextChar); // "3. Tag" o. Ä.
        if (ABBREVIATIONS.has(word.replace(/\./g, ""))) return false;
        if (BEFORE_NUMBER.has(word) && /\d/.test(nextChar)) return false;
        return true;
    }

    function splitSentences(text) {
        const sentences = [];
        const re = /[.!?]+["“”'»)]?\s+(?=[A-ZÄÖÜ0-9„"])/g;
        let start = 0;
        let m;
        while ((m = re.exec(text))) {
            const dot = m.index + m[0].search(/[.!?]/);
            const nextChar = text[m.index + m[0].length] || "";
            if (!isSentenceEnd(text, dot, nextChar)) continue;
            sentences.push(text.slice(start, m.index + m[0].length).trim());
            start = m.index + m[0].length;
        }
        sentences.push(text.slice(start).trim());
        return sentences.filter(Boolean);
    }

    // Harte Trennung am letzten Leerzeichen vor der Höchstlänge
    function hardSplit(text) {
        const parts = [];
        let rest = text;
        while (rest.length > STEP_MAX) {
            const space = rest.lastIndexOf(" ", STEP_MAX);
            const at = space > STEP_MAX / 2 ? space : STEP_MAX;
            parts.push(rest.slice(0, at).trim());
            rest = rest.slice(at).trim();
        }
        if (rest) parts.push(rest);
        return parts;
    }

    function groupSentences(sentences) {
        const chunks = [];
        let current = "";
        for (const sentence of sentences) {
            if (current && current.length + 1 + sentence.length > STEP_CHUNK) {
                chunks.push(current);
                current = sentence;
            } else {
                current = current ? `${current} ${sentence}` : sentence;
            }
        }
        if (current) chunks.push(current);
        return chunks;
    }

    // "1." / "2)" / "Schritt 3:" am Anfang entfernen
    function stripNumbering(text) {
        return text
            .replace(/^(?:schritt\s*\d+\s*[:.)\-–]?\s*|\d{1,2}\s*[.)]\s+|\d{1,2}\s*:\s+)/i, "")
            .trim();
    }

    function splitSteps(text) {
        if (text == null) return [];
        const paragraphs = String(text)
            .replace(/\r\n?/g, "\n")
            .replace(/[ \t]/g, " ")
            .split(/\n+/)
            .map(p => stripNumbering(p.replace(/ {2,}/g, " ").trim()))
            .filter(Boolean);

        const steps = [];
        for (const paragraph of paragraphs) {
            const chunks = paragraph.length <= STEP_SHORT
                ? [paragraph]
                : groupSentences(splitSentences(paragraph));
            for (const chunk of chunks) steps.push(...hardSplit(chunk));
        }
        return steps.map(s => s.trim()).filter(Boolean);
    }


    globalThis.parseIngredient = parseIngredient;
    globalThis.splitSteps = splitSteps;
})();
