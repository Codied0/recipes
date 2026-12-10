# Rezeptmanager

Eine persönliche Rezeptsammlung als Web-App: Die Rezepte kommen per KI-Importdatei in die
Sammlung und lassen sich auf jedem Gerät ansehen. Die App ist vor allem fürs Handy und für
die Küche gedacht.

**Live:** <https://codied0.github.io/recipes/>

## Die Idee

Rezepte abzutippen ist mühsam. Stattdessen bekommt eine KI (Claude, ChatGPT o. Ä.) das
Rezept in beliebiger Form, etwa als Link, kopierten Text, Foto einer Kochbuchseite oder
handgeschriebenen Zettel. Sie wandelt es in ein festes JSON-Format um, und diese Datei wird
auf der Import-Seite eingefügt. Danach liegt das Rezept sauber strukturiert in der Sammlung,
mit umrechenbaren Mengen, einzelnen Arbeitsschritten, Zeiten und Kategorie.

## Funktionen

**Für alle Besucher**

- Übersicht aller Rezepte als Karten, mit Suche nach Titel, Zutaten und Tags sowie einem
  Filter nach Kategorie
- Rezeptansicht mit Foto, Zeiten, Schwierigkeit und Portionen
- Portionsrechner: Die Mengen passen sich automatisch an und werden als Brüche wie ½ oder ¾
  angezeigt, wo das sinnvoll ist
- Zutaten und Arbeitsschritte zum Abhaken beim Kochen
- Kochmodus, der den Bildschirm anlässt
- Rezepte teilen oder als Importdatei exportieren
- Druckansicht

**Nur für den Besitzer (nach Login)**

- Rezepte aus KI-Importdateien importieren, auch mehrere auf einmal
- Vor dem Import wird die Datei geprüft. Fehler erscheinen auf Deutsch und lassen sich
  direkt an die KI zurückgeben.
- Bestehende Rezepte ändern: exportieren, von der KI anpassen lassen, wieder importieren
- Fotos hochladen (direkt mit der Handykamera, werden automatisch verkleinert)
- Rezepte löschen

**Als App**

- Lässt sich als App auf Android und iPhone installieren (Progressive Web App)
- Offline nutzbar: Rezepte und Fotos werden im Hintergrund gespeichert und funktionieren
  auch ohne Empfang
- Mobile-first-Design mit automatischem Dark Mode

## Wie es funktioniert

```
Browser / App
     │
     ├──► GitHub Pages   liefert die Webseite aus (HTML, CSS, JavaScript)
     │
     └──► Supabase       Datenbank (Postgres), Login, Foto-Speicher
```

Es gibt keinen eigenen Server. Die Webseite ist rein statisch und spricht direkt mit
Supabase.

**Sicherheit:** Die Zugriffsregeln liegen in der Datenbank selbst (Row Level Security).
Lesen darf jeder. Schreiben, Löschen und Fotos hochladen darf nur ein Account, der in der
Tabelle `admins` eingetragen ist. Der Schlüssel in `docs/js/config.js` ist der öffentliche
„publishable key“ von Supabase und darf deshalb im Code stehen.

**Import:** Die Datei wird im Browser gegen das JSON-Schema geprüft und dann über die
Datenbankfunktion `import_recipes` in einer einzigen Transaktion gespeichert. Schlägt etwas
fehl, wird nichts gespeichert. Ein Rezept mit gleichem Titel wird überschrieben, ein
vorhandenes Foto bleibt erhalten.

**Offline:** Ein Service Worker speichert die Seiten, die Rezeptdaten und die Fotos. Neue
Inhalte haben immer Vorrang. Der gespeicherte Stand wird nur genutzt, wenn keine Verbindung
besteht.

**Wach halten:** Ein GitHub-Workflow fragt die Datenbank zweimal pro Woche kurz an, damit
das kostenlose Supabase-Projekt nicht wegen Inaktivität pausiert wird.

## Import-Format

Jede Importdatei enthält ein oder mehrere Rezepte:

```json
{
  "format": "rezeptmanager",
  "version": 1,
  "recipes": [
    {
      "title": "Spaghetti Carbonara",
      "category": "Hauptgericht",
      "servings": 4,
      "prepTimeMinutes": 10,
      "cookTimeMinutes": 15,
      "ingredients": [
        { "amount": 400, "unit": "g", "name": "Spaghetti" },
        { "amount": 4, "unit": null, "name": "Eigelb" }
      ],
      "steps": ["Spaghetti bissfest garen.", "…"]
    }
  ]
}
```

Die genaue Beschreibung liegt in [`docs/import-format/`](docs/import-format/):

| Datei | Inhalt |
| --- | --- |
| [`rezept-import.schema.json`](docs/import-format/rezept-import.schema.json) | vollständige Definition als JSON Schema |
| [`beispiel.json`](docs/import-format/beispiel.json) | Beispiel mit zwei Rezepten, eines davon mit Zutatengruppen |
| [`KI-Prompt.md`](docs/import-format/KI-Prompt.md) | Prompt für eine einzelne Umwandlung (über den Knopf auf der Import-Seite kopierbar) |
| [`KI-Chat-Anweisungen.md`](docs/import-format/KI-Chat-Anweisungen.md) | dauerhafte Anweisungen für einen eigenen KI-Chat, der Links, Texte und Fotos automatisch umwandelt |

## Aufbau

```
docs/                          Webseite (von GitHub Pages veröffentlicht)
├── index.html                 Übersicht
├── recipe.html                Rezeptansicht
├── import.html                Login und Import
├── sw.js                      Service Worker (Offline, Installation)
├── manifest.webmanifest       App-Beschreibung für die Installation
├── icons/                     App-Icons
├── css/style.css              Design
├── js/
│   ├── config.js              Supabase-Verbindung
│   ├── app.js                 gemeinsame Funktionen (Daten, Login, PWA)
│   ├── index.js               Übersicht
│   ├── recipe.js              Rezeptansicht
│   ├── import.js              Import
│   └── validate.js            Prüfung der Importdateien
└── import-format/             Format, Beispiel und KI-Prompts

supabase/schema.sql            Tabellen, Zugriffsregeln, Import-Funktion, Foto-Speicher
.github/workflows/             Workflow, der Supabase wach hält
```

## Technik

- HTML, CSS und JavaScript ohne Framework und ohne Build-Schritt
- [Supabase](https://supabase.com): Postgres, Auth, Storage
- [GitHub Pages](https://pages.github.com) für das Hosting
- Service Worker und Web App Manifest für die Installation als App
