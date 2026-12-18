// Teilt den Datensatz in Pakete für die KI.
// Aufruf: node aufteilen.js <recipes.json> <Zielordner> [Rezepte pro Paket, Standard 25]
const fs = require("fs");
const path = require("path");

const [input, outDir, sizeArg] = process.argv.slice(2);
if (!input || !outDir) {
    console.error("Aufruf: node aufteilen.js <recipes.json> <Zielordner> [Paketgröße]");
    process.exit(1);
}
const size = Math.max(1, Number(sizeArg) || 25);
const records = JSON.parse(fs.readFileSync(input, "utf8"));
fs.mkdirSync(outDir, { recursive: true });

let count = 0;
for (let i = 0; i < records.length; i += size) {
    // Nur was die KI braucht – spart Platz im Chat
    const batch = records.slice(i, i + size).map(r => ({
        Url: r.Url, Name: r.Name, Ingredients: r.Ingredients, Instructions: r.Instructions
    }));
    count++;
    const name = `paket-${String(count).padStart(4, "0")}.json`;
    fs.writeFileSync(path.join(outDir, name), JSON.stringify(batch, null, 1));
}
console.log(`${records.length} Rezepte in ${count} Pakete zu je ${size} aufgeteilt: ${path.resolve(outDir)}`);
