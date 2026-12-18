# Prompt: Rezept-Pakete ergänzen (paketweise)

Für jeden KI-Chat. Pro Durchgang diesen Prompt plus den Inhalt einer Paket-Datei
(`paket-0001.json` usw., erzeugt von `aufteilen.js`) einfügen. Die Antwort als
`antwort-0001.json` usw. in einem Ordner speichern und mit `zusammenfuehren.js`
zusammenführen (siehe README in diesem Ordner).

Für die ganze Datei in einem einzigen Chat mit Code-Ausführung: `CHAT-PROMPT.md`.

---

Du bekommst ein JSON-Array mit Rezepten. Jedes Rezept hat eine Kennung `id`,
`Ingredients` (Zutatenzeilen) und `Instructions` (Zubereitung). Einen Titel gibt es
nicht – den schreibst du. Ergänze die fehlenden Angaben.

## Vorgehen pro Rezept

1. **Aussortieren:** Enthält das Rezept **Alkohol oder Schweinefleisch**, gib nur `id`
   und `ausschliessen` (`"alkohol"` oder `"schwein"`) zurück.
   - **Schwein:** alles mit „Schwein“, Speck, Bacon, Pancetta, Schmalz (außer Butter-,
     Gänse-, Entenschmalz), Grieben, Schinken, Salami, Chorizo, Mortadella, Kassler,
     Eisbein, Haxe, Spanferkel, Mett, Hackepeter, Hackfleisch „gemischt“ oder „halb und
     halb“, Bratwurst, Wiener, Frankfurter, Leberwurst, Leberkäse, Fleischwurst, Lyoner
     und andere Würste, Gelatine – jeweils **außer**, wenn ausdrücklich Geflügel, Pute,
     Hähnchen, Rind, Lamm, Fisch, Agar-Agar, vegetarisch oder vegan dabeisteht.
   - **Alkohol:** Wein, Sekt, Prosecco, Champagner, Cidre, Bier, Rum, Wodka, Gin,
     Whisky, Weinbrand, Cognac, Brandy, Calvados, Grappa, Ouzo, Tequila, Schnaps,
     Kirschwasser, Likör (Amaretto, Baileys, Eierlikör, Cointreau …), Sherry, Portwein,
     Marsala, Madeira, Wermut, Sake, Mirin.
   - **Erlaubt:** Weinessig, Balsamico, Weintrauben, Weinblätter, Rum-Aroma,
     Bittermandel-Aroma, Vanilleextrakt, Malzbier, ausdrücklich alkoholfreies Bier oder
     alkoholfreier Wein.
2. **Titel:** ein kurzer, treffender deutscher Rezepttitel (max. 60 Zeichen), wie er in
   einem Kochbuch stehen würde, z. B. „Kartoffel-Lauch-Suppe“, „Pochierte Eier auf Toast
   mit Sauce Hollandaise“.
3. **Restliche Felder sinnvoll abschätzen** aus Zutaten und Zubereitung:
   - **Portionen:** Die Mengen gelten für die Portionszahl des Originals. Steht sie im
     Text („für 4 Personen“), die nehmen; sonst schätzen, z. B. 500 g Nudeln ≈ 4,
     1 kg Fleisch ≈ 4–5, Kuchen mit 26-cm-Form ≈ 12 Stücke, Blech ≈ 20 Stücke.
   - **Arbeitszeit (`prepTime`):** aktive Zeit für Schneiden, Rühren, Formen.
   - **Koch-/Backzeit (`cookTime`):** Zeiten aus der Zubereitung zusammenzählen
     („30 Minuten backen“, „2 Stunden schmoren“), ohne Ruhe- und Kühlzeiten.
     `null`, wenn nichts gegart wird.
   - **Schwierigkeit:** `einfach` (wenige Schritte, keine besondere Technik), `mittel`,
     `schwer` (viele Komponenten, heikle Techniken).
4. Was sich nicht sinnvoll ableiten lässt: `null`.

## Felder der Antwort

| Feld | Inhalt |
| --- | --- |
| `id` | unverändert aus der Eingabe (**Pflicht**) |
| `ausschliessen` | `"alkohol"`, `"schwein"` oder `null` |
| `title` | Rezepttitel, max. 60 Zeichen |
| `servings` | ganze Zahl 1–100 |
| `category` | genau einer von: `Frühstück`, `Vorspeise`, `Hauptgericht`, `Beilage`, `Salat`, `Suppe`, `Dessert`, `Gebäck`, `Snack`, `Getränk`, `Sonstiges` |
| `prepTime` | Minuten (ganze Zahl) oder `null` |
| `cookTime` | Minuten (ganze Zahl) oder `null` |
| `difficulty` | `einfach`, `mittel` oder `schwer` |
| `description` | **ein** kurzer, selbst formulierter Satz (max. 200 Zeichen), was das Gericht ausmacht – keinen Text aus der Anleitung kopieren |
| `tags` | 2–6 Schlagworte, kleingeschrieben, z. B. `vegetarisch`, `vegan`, `schnell`, `party`, `weihnachten`, `italienisch`, `low carb`. `vegetarisch`/`vegan` nur, wenn es laut Zutaten stimmt |

Kategorie-Hinweise: Kuchen, Kekse, Brot und Brötchen → `Gebäck`; Aufläufe, Pasta,
Pizza, Fleisch- und Fischgerichte, sättigende Eintöpfe → `Hauptgericht`; klare Suppen
und Cremesuppen → `Suppe`; Saucen, Dips, Marmeladen, Gewürzmischungen → `Sonstiges`.

## Ausgabe

- **Nur** ein JSON-Array zurückgeben, ohne Erklärungen und ohne Markdown-Codeblock.
- Genau **ein Eintrag pro Rezept** der Eingabe, in derselben Reihenfolge.
- Zutaten und Zubereitung **nicht** zurückgeben.

Beispiel:

[
  {
    "id": "k3f9a1c2b7d4e5f60",
    "ausschliessen": null,
    "title": "Kartoffelauflauf mit Hackfleisch",
    "servings": 4,
    "category": "Hauptgericht",
    "prepTime": 20,
    "cookTime": 45,
    "difficulty": "einfach",
    "description": "Deftiger Auflauf mit Kartoffeln, Rinderhack und einer würzigen Käsekruste.",
    "tags": ["auflauf", "hackfleisch", "familienessen"]
  },
  {
    "id": "k0b1c2d3e4f5a6b7c",
    "ausschliessen": "alkohol"
  }
]

Hier sind die Rezepte:
