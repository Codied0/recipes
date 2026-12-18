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
  Filter nach Kategorie. Weitere Rezepte werden beim Scrollen nachgeladen.
- Rezeptansicht mit Foto, Zeiten, Schwierigkeit und Portionen
- Portionsrechner: Die Mengen passen sich automatisch an und werden als Brüche wie ½ oder ¾
  angezeigt, wo das sinnvoll ist
- Zutaten und Arbeitsschritte zum Abhaken beim Kochen
- Kochmodus, der den Bildschirm anlässt
- Rezepte teilen oder als Importdatei exportieren
- Druckansicht

**Für angemeldete Mitglieder**

- Zugriff auf Sammlungen, die nur für Angemeldete freigegeben sind (eigene Registerkarte
  je Sammlung, getrennt von „Meine Rezepte“)
- Favoriten (♥), die mit dem Konto gespeichert und auf allen Geräten gleich sind
- Accounts legt nur der Besitzer im Supabase-Dashboard an, eine Selbstregistrierung gibt
  es nicht

**Nur für den Besitzer (Admin)**

- Rezepte aus KI-Importdateien importieren, auch mehrere auf einmal
- Vor dem Import wird die Datei geprüft. Fehler erscheinen auf Deutsch und lassen sich
  direkt an die KI zurückgeben.
- Bestehende Rezepte ändern: exportieren, von der KI anpassen lassen, wieder importieren
- Fotos hochladen (direkt mit der Handykamera, werden automatisch verkleinert)
- Rezepte löschen
- Ganze Datensätze (JSON, JSON Lines oder CSV) als eigene Sammlung importieren: Felder
  zuordnen, Zutatenzeilen wie „1/2 TL Zimt“ werden automatisch zerlegt, Vorschau vor dem
  Hochladen. Sammlungen sind standardmäßig nur für Angemeldete sichtbar.
- Ganze Sammlungen löschen (mit allen Rezepten, Favoriten darauf und hochgeladenen Fotos)
- Fotovorschläge von [Pexels](https://www.pexels.com) mit Angabe des Fotografen; Rezepte
  ohne Foto bekommen automatisch einen Vorschlag, der bestätigt oder ersetzt werden kann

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
Rezepte ohne Sammlung und aus öffentlichen Sammlungen darf jeder lesen, die übrigen
Sammlungen nur angemeldete Accounts. Favoriten sieht jeder nur selbst. Schreiben, Löschen und Fotos hochladen darf nur ein Account, der in der
Tabelle `admins` eingetragen ist. Der Schlüssel in `docs/js/config.js` ist der öffentliche
„publishable key“ von Supabase und darf deshalb im Code stehen.

**Import:** Die Datei wird im Browser gegen das JSON-Schema geprüft und dann über die
Datenbankfunktion `import_recipes` in einer einzigen Transaktion gespeichert. Schlägt etwas
fehl, wird nichts gespeichert. Ein Rezept mit gleichem Titel wird überschrieben, ein
vorhandenes Foto bleibt erhalten.

**Suche:** Suche, Kategorien und seitenweises Laden laufen über die Datenbankfunktionen
`search_recipes` und `recipe_categories`, damit auch große Sammlungen schnell bleiben.

**Fotos:** Die Edge Function `photos` fragt Pexels an. Der API-Schlüssel liegt nur als
Secret bei Supabase. Ein Zeitplan (`pg_cron`) ruft sie regelmäßig auf und versorgt Rezepte
ohne Foto nach und nach mit Vorschlägen.

**Offline:** Ein Service Worker speichert die Seiten, die Rezeptdaten und die Fotos. Neue
Inhalte haben immer Vorrang. Der gespeicherte Stand wird nur genutzt, wenn keine Verbindung
besteht. Beim Abmelden werden die gespeicherten Rezeptdaten gelöscht.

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
├── import.html                Import (KI-Datei und Datensätze)
├── login.html                 Anmeldung
├── sw.js                      Service Worker (Offline, Installation)
├── manifest.webmanifest       App-Beschreibung für die Installation
├── icons/                     App-Icons
├── css/style.css              Design
├── css/import.css             Zusatz-Design der Import-Seite
├── js/
│   ├── config.js              Supabase-Verbindung
│   ├── app.js                 gemeinsame Funktionen (Daten, Login, PWA)
│   ├── index.js               Übersicht
│   ├── recipe.js              Rezeptansicht
│   ├── import.js              Import
│   ├── login.js               Anmeldung
│   ├── dataset-import.js      Datensatz-Import
│   ├── ingredient-parser.js   zerlegt Zutatenzeilen und Anleitungstexte
│   └── validate.js            Prüfung der Importdateien
└── import-format/             Format, Beispiel und KI-Prompts

supabase/schema.sql            Tabellen, Zugriffsregeln, Import-Funktion, Foto-Speicher
supabase/migration-002.sql     Sammlungen, Favoriten, Suche (nach schema.sql ausführen)
supabase/functions/photos/     Edge Function für Fotovorschläge
supabase/photos-cron.sql       Zeitplan für die automatische Fotosuche
tools/datensatz-ergaenzen/     Prompts und Skripte, um Datensätze per KI aufzubereiten
.github/workflows/             Workflow, der Supabase wach hält
```

## Technik

- HTML, CSS und JavaScript ohne Framework und ohne Build-Schritt
- [Supabase](https://supabase.com): Postgres, Auth, Storage
- [GitHub Pages](https://pages.github.com) für das Hosting
- Service Worker und Web App Manifest für die Installation als App
