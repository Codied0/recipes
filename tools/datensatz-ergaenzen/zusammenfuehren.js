// Fügt die KI-Antworten (antwort-*.json) in den Datensatz ein.
// Aufruf: node zusammenfuehren.js <recipes.json> <Ordner mit Antworten> <Ausgabedatei>
// Die Ausgabedatei auf der Import-Seite unter "Datensatz importieren" in dieselbe
// Sammlung importieren: vorhandene Rezepte werden über die Url aktualisiert.
const fs = require("fs");
const path = require("path");

const [input, answerDir, output] = process.argv.slice(2);
if (!input || !answerDir || !output) {
    console.error("Aufruf: node zusammenfuehren.js <recipes.json> <Antwort-Ordner> <Ausgabe.json>");
    process.exit(1);
}

const CATEGORIES = ["Frühstück", "Vorspeise", "Hauptgericht", "Beilage", "Salat", "Suppe",
    "Dessert", "Gebäck", "Snack", "Getränk", "Sonstiges"];
const DIFFICULTIES = ["einfach", "mittel", "schwer"];

const int = (v, min, max) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) && n >= min && n <= max ? n : null;
};

// Antwort lesen: tolerant gegenüber Codeblöcken und Text drumherum
function readAnswer(file) {
    const text = fs.readFileSync(file, "utf8");
    const start = text.indexOf("[");
    const end = text.lastIndexOf("]");
    if (start === -1 || end <= start) throw new Error("kein JSON-Array gefunden");
    return JSON.parse(text.slice(start, end + 1));
}

const records = JSON.parse(fs.readFileSync(input, "utf8"));
// Der Datensatz enthält manche Url mehrfach: alle Kopien ergänzen
const byUrl = new Map();
for (const r of records) {
    if (!byUrl.has(r.Url)) byUrl.set(r.Url, []);
    byUrl.get(r.Url).push(r);
}
const stats = { dateien: 0, ergaenzt: 0, unbekannteUrl: 0, fehlerhafteDateien: [], herkunft: {} };

const files = fs.readdirSync(answerDir).filter(f => /\.json$/i.test(f)).sort();
for (const f of files) {
    let answers;
    try {
        answers = readAnswer(path.join(answerDir, f));
    } catch (error) {
        stats.fehlerhafteDateien.push(`${f}: ${error.message}`);
        continue;
    }
    stats.dateien++;
    for (const a of answers) {
        const copies = a && byUrl.get(a.Url);
        if (!copies) { stats.unbekannteUrl++; continue; }
        for (const record of copies) applyAnswer(record, a);
        const origin = typeof a.herkunft === "string" ? a.herkunft : "unbekannt";
        stats.herkunft[origin] = (stats.herkunft[origin] || 0) + 1;
        stats.ergaenzt++;
    }
}

function applyAnswer(record, a) {
    const servings = int(a.servings, 1, 100);
    const prep = int(a.prepTime, 1, 2880);
    const cook = int(a.cookTime, 1, 2880);
    if (servings) record.servings = servings;
    if (CATEGORIES.includes(a.category)) record.category = a.category;
    if (prep) record.prepTime = prep;
    if (cook) record.cookTime = cook;
    if (DIFFICULTIES.includes(a.difficulty)) record.difficulty = a.difficulty;
    if (typeof a.description === "string" && a.description.trim()) {
        record.description = a.description.trim().slice(0, 300);
    }
    if (Array.isArray(a.tags)) {
        record.tags = a.tags.filter(t => typeof t === "string" && t.trim()).slice(0, 10);
    }
}

fs.writeFileSync(output, JSON.stringify(records));
console.log(`${stats.ergaenzt} von ${records.length} Rezepten ergänzt (aus ${stats.dateien} Antwortdateien).`);
console.log("Herkunft:", stats.herkunft);
if (stats.unbekannteUrl) console.log(`${stats.unbekannteUrl} Einträge mit unbekannter Url übersprungen.`);
if (stats.fehlerhafteDateien.length) console.log("Nicht lesbar:\n  " + stats.fehlerhafteDateien.join("\n  "));
console.log(`Gespeichert: ${path.resolve(output)}`);
