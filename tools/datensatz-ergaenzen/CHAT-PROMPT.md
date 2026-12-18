# Prompt: ganzen Datensatz in einem Chat bearbeiten

Für einen KI-Chat, der **Dateien annehmen und Code ausführen** kann (z. B. Claude mit
Code-Ausführung oder ChatGPT mit Datenanalyse). `recipes.json` (16 MB) **als Datei
anhängen** und darunter alles ab der Linie einfügen. Danach mit „weiter“ antworten,
bis alle Teile fertig sind.

Ergebnis: Dateien `rezepte-teil-01.json`, `rezepte-teil-02.json` … → jede auf der
Import-Seite unter „Datensatz importieren“ in die Sammlung importieren (Felder werden
automatisch zugeordnet; „Quelle (Link)“ bleibt leer).

---

Im Anhang ist `recipes.json`, das „German Recipes Dataset“ (chefkoch.de): ein JSON-Array
mit 12.190 Einträgen mit `Url`, `Name`, `Ingredients` (Liste von Zutatenzeilen wie
„500 g Mehl“), `Instructions` (Fließtext), `Day`, `Month`, `Year`, `Weekday`.

**Wichtig – der Datensatz ist fehlerhaft:** `Name` und `Url` passen bei den meisten
Einträgen **nicht** zum Inhalt (es gibt nur ~192 verschiedene Namen, z. B. heißen 329
Einträge „Fischsuppe“, darunter auch pochierte Eier auf Toast). Viele Rezepte kommen
mehrfach vor; es gibt nur rund 4.300 verschiedene. **Ignoriere `Name`, `Url` und die
Datumsfelder vollständig.** Verlässlich sind nur `Ingredients` und `Instructions`.

Bereite den Datensatz für meine Rezept-App auf. Arbeite selbstständig alle Schritte ab
und frag nur nach, wenn etwas wirklich unklar ist.

## Schritt 1 (Code): Duplikate entfernen und Kennung vergeben

- Zwei Einträge sind gleich, wenn `Ingredients` **und** `Instructions` identisch sind.
  Behalte jeweils den ersten.
- Gib jedem Rezept `id` = `"k"` + die ersten 16 Zeichen des SHA-1-Hex-Hashes von
  `json.dumps([Ingredients, Instructions], ensure_ascii=False, separators=(",", ":"))`
  (genau so, damit die Kennungen zu `aufteilen.js` passen).

## Schritt 2 (Code + Prüfung): Alkohol und Schweinefleisch aussortieren

Ein Rezept wird **entfernt**, wenn eine Zutatenzeile einen dieser Begriffe enthält
(Groß-/Kleinschreibung egal, auch als Wortteil). Prüfe danach jeden Treffer, der nur
durch einen Wortteil zustande kam, auf Fehlalarme (Liste unten).

**Schwein:**
- „schwein“ (Schweinefleisch, -filet, -bauch, -schmalz …), Spanferkel, Ferkel, Eisbein,
  Haxe/Hachse (außer Kalb, Lamm, Pute, Gans, Ente), Kassler/Kasseler, Schäufele,
  Saumagen, Wammerl
- Speck, Bacon, Pancetta, Guanciale, Lardo, Grieben, Schmalz (außer Butterschmalz,
  Gänseschmalz, Entenschmalz)
- Schinken, Prosciutto, Parmaschinken, Serrano, Coppa
- Salami, Chorizo, Mortadella, Bratwurst, Nürnberger, Thüringer, Weißwurst, Wiener,
  Frankfurter, Krakauer, Cabanossi, Fleischwurst, Lyoner, Leberwurst, Leberkäse,
  Blutwurst, Mettwurst, Teewurst, Bockwurst, Knackwurst, Landjäger, Debrecziner
- Mett, Hackepeter, Hackfleisch „gemischt“ oder „halb und halb“
- Gelatine
- **Ausnahme** für alle Punkte: Die Zeile sagt ausdrücklich Geflügel, Pute, Hähnchen,
  Huhn, Rind, Kalb, Lamm, Fisch, Agar-Agar, halal, vegetarisch oder vegan (z. B.
  „Putenschinken“, „Rindersalami“, „Geflügelwiener“, „Rindergelatine“, „veganer Speck“).

**Alkohol:**
- Wein, Weißwein, Rotwein, Roséwein, Glühwein, Sekt, Prosecco, Champagner, Cidre
- Bier, Weizenbier, Starkbier, Radler
- Rum, Wodka, Gin, Whisky/Whiskey, Weinbrand, Cognac, Brandy, Calvados, Grappa, Ouzo,
  Tequila, Schnaps, Obstler, Korn, Kirschwasser, Himbeergeist, Sake, Mirin, Sherry,
  Portwein, Marsala, Madeira, Wermut, Vermouth, Martini
- Likör (Amaretto, Baileys, Eierlikör, Kahlúa, Grand Marnier, Cointreau, Triple Sec,
  Limoncello, Kirsch-, Orangenlikör …), Rumtopf
- **Erlaubt:** Weinessig, Rot-/Weißweinessig, Balsamico, Weintrauben, Weinbeeren,
  Weinblätter, Weinstein(backpulver), Rum-Aroma, Bittermandel-Aroma, Vanilleextrakt,
  Bierhefe, Malzbier, ausdrücklich „alkoholfreies Bier“ oder „alkoholfreier Wein“

Weitere Fehlalarme, die **kein** Grund zum Aussortieren sind: „Speckbohnen“ (Bohnensorte),
„Wiener Schnitzel“ vom Kalb, „Wiener Masse“ (Biskuit), „Schweineohren“ als Blätterteig-
gebäck, „Rumpsteak“, „Ginster“, „Korn“ im Sinne von Getreide („Vollkornmehl“, „Körner“).

## Schritt 3: Felder ergänzen

Für jedes verbleibende Rezept:

| Feld | Inhalt |
| --- | --- |
| `title` | kurzer, treffender deutscher Titel (max. 60 Zeichen), wie in einem Kochbuch |
| `servings` | ganze Zahl 1–100; steht sie im Text („für 4 Personen“), die nehmen, sonst aus den Mengen schätzen (500 g Nudeln ≈ 4, 1 kg Fleisch ≈ 4–5, Kuchen 26-cm-Form ≈ 12, Blech ≈ 20) |
| `category` | genau einer von: `Frühstück`, `Vorspeise`, `Hauptgericht`, `Beilage`, `Salat`, `Suppe`, `Dessert`, `Gebäck`, `Snack`, `Getränk`, `Sonstiges` |
| `prepTime` | aktive Arbeitszeit in Minuten (ganze Zahl) oder `null` |
| `cookTime` | Koch-/Back-/Garzeit aus der Anleitung zusammengezählt, ohne Ruhe-/Kühlzeiten; `null`, wenn nichts gegart wird |
| `difficulty` | `einfach`, `mittel` oder `schwer` |
| `description` | ein kurzer, selbst formulierter Satz (max. 200 Zeichen) – nicht aus der Anleitung kopieren |
| `tags` | 2–6 Schlagworte, kleingeschrieben (`vegetarisch`, `vegan`, `schnell`, `kuchen`, `auflauf`, `italienisch`, `weihnachten`, `low carb` …); `vegetarisch`/`vegan` nur, wenn es laut Zutaten wirklich stimmt |

Kategorie-Hinweise: Kuchen, Torten, Kekse, Brot, Brötchen → `Gebäck`; Aufläufe, Pasta,
Pizza, Fleisch- und Fischgerichte, sättigende Eintöpfe → `Hauptgericht`; klare Suppen und
Cremesuppen → `Suppe`; Saucen, Dips, Dressings, Marmeladen, Gewürzmischungen → `Sonstiges`;
Cocktails, Smoothies → `Getränk`.

So gehst du vor:
1. **Mit Code für alle Rezepte vorbelegen:** `cookTime` per Mustersuche in der Anleitung
   („30 Min.“, „1 Stunde“, „ca. 20–25 Minuten“ → obere Grenze), `prepTime` grob aus der
   Zahl der Zutaten und Arbeitsschritte, Portionen aus Hinweisen im Text, `vegetarisch`/
   `vegan` aus den Zutaten.
2. **Titel, Kategorie, Portionen, Schwierigkeit, Beschreibung und Tags selbst festlegen,**
   indem du die Rezepte liest – in Teilen zu je **300 Rezepten**. Korrigiere dabei die
   vorbelegten Werte, wo sie nicht passen.
3. Nach jedem Teil: die fertigen Rezepte dieses Teils als `rezepte-teil-NN.json` zum
   Download bereitstellen, kurz melden „Teil NN von MM fertig (x Rezepte)“ und auf
   „weiter“ warten. Bewahre den Fortschritt in einer Datei auf, damit nach „weiter“ nahtlos
   fortgesetzt wird. Geht der Zwischenstand verloren, sag mir das und bei welchem Teil wir
   neu ansetzen.

## Ausgabeformat jeder Teil-Datei

JSON-Array, UTF-8 (Umlaute nicht escapen), ein Objekt pro Rezept mit genau diesen Feldern:

    id, Name (= dein title), Ingredients (unverändert), Instructions (unverändert),
    servings, category, prepTime, cookTime, difficulty, description, tags

Prüfe vor jeder Ausgabe mit Code:
- `category` und `difficulty` sind erlaubte Werte, `servings` 1–100, Zeiten 1–2880 oder `null`,
- jeder `Name` ist nicht leer und höchstens 60 Zeichen lang,
- kein Rezept enthält einen Ausschluss-Begriff aus Schritt 2 (außer den Ausnahmen).

## Zum Schluss

Erstelle zusätzlich:
- **`aussortiert.csv`** mit `id;Grund;Begriff;Zutatenzeile` für alle aussortierten Rezepte,
- **`bericht.md`** mit: Einträge vorher, Duplikate, aussortiert (Alkohol / Schwein), übrig;
  Verteilung der Kategorien und Schwierigkeiten; 10 zufällige Beispiele mit allen Feldern.
