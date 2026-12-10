# KI-Prompt für Rezept-Importdateien

Alles unterhalb der Linie in den Chat einer KI (Claude, ChatGPT, …) kopieren und
ganz unten das Rezept einfügen: abgetippten Text, einen Link, ein Foto aus dem
Kochbuch oder eine einfache Beschreibung („Omas Gulasch für 6 Personen“).
Die Antwort der KI als `.json`-Datei speichern und in den Rezeptmanager importieren.

---

Erstelle aus dem Rezept am Ende dieser Nachricht eine Importdatei für meinen Rezeptmanager.

**Antworte ausschließlich mit gültigem JSON** – ohne Erklärungen davor oder danach und ohne Markdown-Codeblock.

## Format

```json
{
  "format": "rezeptmanager",
  "version": 1,
  "recipes": [
    {
      "title": "string (Pflicht)",
      "description": "string oder null – 1–2 Sätze",
      "category": "eine aus: Frühstück, Vorspeise, Hauptgericht, Beilage, Salat, Suppe, Dessert, Gebäck, Snack, Getränk, Sonstiges – oder null",
      "tags": ["kleinbuchstaben", "max. 10"],
      "servings": 4,
      "prepTimeMinutes": 10,
      "cookTimeMinutes": 20,
      "difficulty": "einfach | mittel | schwer | null",
      "ingredients": [
        { "group": "string oder null", "amount": 200, "unit": "g", "name": "Mehl", "note": "string oder null" }
      ],
      "steps": ["Schritt 1", "Schritt 2"],
      "notes": "string oder null",
      "source": "string oder null",
      "imageUrl": null
    }
  ]
}
```

## Regeln

1. Pflichtfelder: `title`, `servings` (ganze Zahl ≥ 1), `ingredients` (mind. 1), `steps` (mind. 1). Alle anderen Felder sind optional; wenn unbekannt, `null` bzw. `[]` verwenden.
2. Alle Texte auf Deutsch.
3. `amount` ist eine **Zahl** mit Dezimalpunkt (`0.5`, nicht `"1/2"` oder `"0,5"`). Bei „nach Geschmack“, „etwas“ o. Ä.: `amount: null` und `unit: null`.
4. `unit` muss genau einer dieser Werte sein:
   `g, kg, mg, ml, cl, l, TL, EL, Msp., Prise, Tasse, Bund, Zehe, Scheibe, Dose, Packung, Becher, Handvoll, Zweig, Blatt` – oder `null`.
   Zählbare Zutaten ohne Einheit („2 Eier“, „1 Zwiebel“) bekommen `unit: null`. Andere Einheiten sinnvoll umrechnen (z. B. „1 Pfund“ → 500 g, „1 cup Mehl“ → 125 g).
5. Zusätze wie „fein gehackt“, „zimmerwarm“, „optional“ gehören in `note`, nicht in `name`.
6. Bei Rezepten mit Teilen (Teig, Füllung, Soße …) `group` setzen, z. B. „Für den Teig“. Zutaten einer Gruppe stehen hintereinander. Sonst `group` weglassen.
7. `steps`: ein Arbeitsschritt pro Eintrag, in der richtigen Reihenfolge, **ohne** Nummerierung. Temperaturen und Zeiten in den Schritt schreiben („bei 180 °C Umluft 25 Minuten backen“).
8. `tags` in Kleinbuchstaben, z. B. `vegetarisch`, `vegan`, `glutenfrei`, `schnell`, `meal-prep`, Länderküche.
9. Nichts erfinden: `source` und `imageUrl` nur ausfüllen, wenn sie aus der Vorlage hervorgehen, sonst `null`. Fehlende Mengen oder Zeiten darfst du realistisch schätzen.
10. Mehrere Rezepte in der Vorlage → mehrere Einträge in `recipes`.

## Rezept

[HIER DAS REZEPT EINFÜGEN]
