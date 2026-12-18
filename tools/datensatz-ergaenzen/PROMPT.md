# Prompt: Rezept-Datensatz ergänzen

Diesen Prompt zusammen mit einer Paket-Datei (`paket-0001.json` usw., erzeugt von
`aufteilen.js`) in eine KI geben. Am besten eine KI mit Websuche bzw. Web-Zugriff,
damit sie die Angaben auf der Originalseite nachsehen kann.
Die Antwort als `antwort-0001.json` usw. speichern (Nummer wie das Paket).

---

Du ergänzt fehlende Angaben in einer Liste von Rezepten. Du bekommst ein JSON-Array.
Jedes Rezept hat `Url` (Originalseite), `Name`, `Ingredients` (Zutatenzeilen) und
`Instructions` (Zubereitung).

## Vorgehen pro Rezept

1. **Zuerst die Quelle:** Wenn du Webseiten öffnen kannst, öffne die `Url` und übernimm
   von dort Portionen, Arbeitszeit, Koch-/Backzeit, Schwierigkeitsgrad und passende
   Schlagworte. Rechne Zeiten in Minuten um.
2. **Sonst sinnvoll abschätzen** aus Titel, Zutaten und Zubereitung:
   - **Portionen:** Die Zutatenmengen gelten für die Portionszahl des Originals. Schätze
     sie aus den Mengen, z. B. 500 g Nudeln ≈ 4 Portionen, 1 kg Fleisch ≈ 4–5 Portionen,
     ein Kuchen mit 26-cm-Form ≈ 12 Stücke, ein Blech ≈ 20 Stücke. Bei Getränken die
     Anzahl Gläser, bei Saucen/Dips die Personenzahl.
   - **Arbeitszeit (prepTime):** aktive Zeit für Schneiden, Rühren, Formen usw.
   - **Koch-/Backzeit (cookTime):** Zeiten aus der Zubereitung zusammenzählen
     („30 Minuten backen“, „2 Stunden schmoren“). Ruhe- und Kühlzeiten nicht mitzählen.
     0 oder null, wenn nichts gegart wird.
   - **Schwierigkeit:** einfach (wenige Schritte, keine besondere Technik), mittel,
     schwer (viele Komponenten, heikle Techniken wie Blätterteig, Soufflé, Temperieren).
3. **Nie raten, was sich nicht sinnvoll ableiten lässt:** dann `null`.

## Felder der Antwort

| Feld | Inhalt |
| --- | --- |
| `Url` | unverändert aus der Eingabe (zur Zuordnung, **Pflicht**) |
| `servings` | ganze Zahl 1–100 |
| `category` | genau einer dieser Werte: `Frühstück`, `Vorspeise`, `Hauptgericht`, `Beilage`, `Salat`, `Suppe`, `Dessert`, `Gebäck`, `Snack`, `Getränk`, `Sonstiges` |
| `prepTime` | Arbeitszeit in Minuten (ganze Zahl) oder `null` |
| `cookTime` | Koch-/Backzeit in Minuten (ganze Zahl) oder `null` |
| `difficulty` | `einfach`, `mittel` oder `schwer` |
| `description` | **ein** kurzer, selbst formulierter Satz (max. 200 Zeichen), was das Gericht ausmacht. Keinen Text von der Webseite kopieren. |
| `tags` | 2–6 Schlagworte, kleingeschrieben, z. B. `vegetarisch`, `vegan`, `schnell`, `party`, `weihnachten`, `italienisch`, `low carb`. `vegetarisch`/`vegan` nur, wenn es laut Zutaten stimmt. |
| `herkunft` | `quelle`, wenn die Werte von der Webseite stammen, `teilweise`, wenn nur einige, sonst `geschätzt` |

Kategorie-Hinweise: Kuchen, Kekse, Brot und Brötchen → `Gebäck`; Aufläufe, Eintöpfe mit
Fleisch, Pasta → `Hauptgericht`; Saucen, Dips, Marmeladen, Gewürzmischungen → `Sonstiges`;
klare Suppen und Cremesuppen → `Suppe`, sättigende Eintöpfe → `Hauptgericht`.

## Ausgabe

- Gib **nur** ein JSON-Array zurück, ohne Erklärungen davor oder danach und ohne
  Markdown-Codeblock.
- Genau **ein Eintrag pro Rezept** der Eingabe, in derselben Reihenfolge.
- Zutaten und Zubereitung **nicht** zurückgeben.

Beispiel:

[
  {
    "Url": "https://www.chefkoch.de/rezepte/123/",
    "servings": 4,
    "category": "Hauptgericht",
    "prepTime": 20,
    "cookTime": 45,
    "difficulty": "einfach",
    "description": "Deftiger Auflauf mit Kartoffeln, Hackfleisch und einer würzigen Käsekruste.",
    "tags": ["auflauf", "hackfleisch", "familienessen"],
    "herkunft": "geschätzt"
  }
]

Hier sind die Rezepte:
