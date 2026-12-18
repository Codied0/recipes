// Bereitet den Kaggle-Datensatz für die KI vor.
//
// Achtung: Im "German Recipes Dataset" passen Name und Url bei den meisten Einträgen
// nicht zum Inhalt, und viele Rezepte kommen mehrfach vor. Deshalb:
//   - Duplikate werden über den Inhalt (Zutaten + Anleitung) entfernt,
//   - jedes Rezept bekommt eine Kennung "id" aus dem Inhalt,
//   - Name und Url werden nicht weitergegeben (die KI schreibt einen neuen Titel).
//
// Aufruf: node aufteilen.js <recipes.json> <Zielordner> [Rezepte pro Paket, Standard 25]
// Ergebnis: <Zielordner>/basis.json (alle Rezepte mit id) und paket-0001.json …
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const [input, outDir, sizeArg] = process.argv.slice(2);
if (!input || !outDir) {
    console.error("Aufruf: node aufteilen.js <recipes.json> <Zielordner> [Paketgröße]");
    process.exit(1);
}
const size = Math.max(1, Number(sizeArg) || 25);
const records = JSON.parse(fs.readFileSync(input, "utf8"));

const contentId = r => "k" + crypto.createHash("sha1")
    .update(JSON.stringify([r.Ingredients, r.Instructions])).digest("hex").slice(0, 16);

const unique = new Map();
for (const r of records) {
    const id = contentId(r);
    if (!unique.has(id)) unique.set(id, { id, Ingredients: r.Ingredients, Instructions: r.Instructions });
}
const basis = [...unique.values()];

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "basis.json"), JSON.stringify(basis));

let count = 0;
for (let i = 0; i < basis.length; i += size) {
    count++;
    const name = `paket-${String(count).padStart(4, "0")}.json`;
    fs.writeFileSync(path.join(outDir, name), JSON.stringify(basis.slice(i, i + size), null, 1));
}
console.log(`${records.length} Einträge, davon ${basis.length} verschiedene Rezepte.`);
console.log(`${count} Pakete zu je ${size} Rezepten in ${path.resolve(outDir)} (dazu basis.json).`);
