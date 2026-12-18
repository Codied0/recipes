// Fügt die KI-Antworten (antwort-*.json) mit den Rezepten aus basis.json zusammen.
// Aufruf: node zusammenfuehren.js <basis.json> <Ordner mit Antworten> <Ausgabedatei>
//
// Ausgegeben werden nur Rezepte, für die es eine Antwort gibt und die nicht
// aussortiert wurden (Alkohol, Schwein). Die Ausgabedatei auf der Import-Seite unter
// "Datensatz importieren" in die Sammlung importieren – das kann nach jedem Teil
// passieren, bereits importierte Rezepte werden über die "id" aktualisiert.
const fs = require("fs");
const path = require("path");

const [input, answerDir, output] = process.argv.slice(2);
if (!input || !answerDir || !output) {
    console.error("Aufruf: node zusammenfuehren.js <basis.json> <Antwort-Ordner> <Ausgabe.json>");
    process.exit(1);
}

const CATEGORIES = ["Frühstück", "Vorspeise", "Hauptgericht", "Beilage", "Salat", "Suppe",
    "Dessert", "Gebäck", "Snack", "Getränk", "Sonstiges"];
const DIFFICULTIES = ["einfach", "mittel", "schwer"];

const int = (v, min, max) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) && n >= min && n <= max ? n : null;
};
const text = (v, max) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

// Antwort lesen: tolerant gegenüber Codeblöcken und Text drumherum
function readAnswer(file) {
    const content = fs.readFileSync(file, "utf8");
    const start = content.indexOf("[");
    const end = content.lastIndexOf("]");
    if (start === -1 || end <= start) throw new Error("kein JSON-Array gefunden");
    return JSON.parse(content.slice(start, end + 1));
}

const basis = JSON.parse(fs.readFileSync(input, "utf8"));
if (!basis.length || !basis[0].id) {
    console.error("Bitte die basis.json aus aufteilen.js angeben (nicht die Original-recipes.json).");
    process.exit(1);
}
const byId = new Map(basis.map(r => [r.id, r]));
const results = new Map();   // id -> fertiges Rezept
const excluded = new Map();  // id -> Grund
const stats = { unbekannteId: 0, ohneTitel: 0, fehlerhafteDateien: [] };

const files = fs.readdirSync(answerDir).filter(f => /\.json$/i.test(f)).sort();
for (const f of files) {
    let answers;
    try {
        answers = readAnswer(path.join(answerDir, f));
    } catch (error) {
        stats.fehlerhafteDateien.push(`${f}: ${error.message}`);
        continue;
    }
    for (const a of answers) {
        const record = a && byId.get(a.id);
        if (!record) { stats.unbekannteId++; continue; }

        const reason = text(a.ausschliessen, 30);
        if (reason) {
            excluded.set(a.id, reason.toLowerCase());
            results.delete(a.id);
            continue;
        }
        const title = text(a.title, 120);
        if (!title) { stats.ohneTitel++; continue; }

        const recipe = { id: record.id, Name: title, Ingredients: record.Ingredients, Instructions: record.Instructions };
        const servings = int(a.servings, 1, 100);
        const prep = int(a.prepTime, 1, 2880);
        const cook = int(a.cookTime, 1, 2880);
        if (servings) recipe.servings = servings;
        if (CATEGORIES.includes(a.category)) recipe.category = a.category;
        if (prep) recipe.prepTime = prep;
        if (cook) recipe.cookTime = cook;
        if (DIFFICULTIES.includes(a.difficulty)) recipe.difficulty = a.difficulty;
        const description = text(a.description, 300);
        if (description) recipe.description = description;
        if (Array.isArray(a.tags)) {
            recipe.tags = a.tags.filter(t => typeof t === "string" && t.trim()).slice(0, 10);
        }
        excluded.delete(a.id);
        results.set(a.id, recipe);
    }
}

const reasons = {};
for (const reason of excluded.values()) reasons[reason] = (reasons[reason] || 0) + 1;

fs.writeFileSync(output, JSON.stringify([...results.values()]));
console.log(`${results.size} Rezepte ausgegeben, ${excluded.size} aussortiert`, reasons,
    `– noch ohne Antwort: ${basis.length - results.size - excluded.size} von ${basis.length}.`);
if (stats.ohneTitel) console.log(`${stats.ohneTitel} Antworten ohne Titel übersprungen.`);
if (stats.unbekannteId) console.log(`${stats.unbekannteId} Antworten mit unbekannter id übersprungen.`);
if (stats.fehlerhafteDateien.length) console.log("Nicht lesbar:\n  " + stats.fehlerhafteDateien.join("\n  "));
console.log(`Gespeichert: ${path.resolve(output)}`);
