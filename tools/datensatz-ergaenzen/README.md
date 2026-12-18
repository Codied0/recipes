# Datensatz ergänzen (Kaggle „German Recipes Dataset“)

Der Datensatz hat Fehler: Bei den meisten Einträgen passen **Name und Url nicht zum
Inhalt**, und viele Rezepte kommen mehrfach vor. Von 12.190 Einträgen sind nur
4.291 verschiedene Rezepte. Deshalb nicht die Rohdatei importieren, sondern erst von
einer KI Titel und fehlende Angaben ergänzen lassen. Rezepte mit Alkohol oder
Schweinefleisch sortiert die KI dabei aus.

Es gibt zwei Wege:

## A) Ein Chat mit Code-Ausführung erledigt alles

`recipes.json` als Datei an einen Chat anhängen (z. B. Claude mit Code-Ausführung oder
ChatGPT mit Datenanalyse) und den Prompt aus [`CHAT-PROMPT.md`](CHAT-PROMPT.md)
einfügen. Der Chat liefert `rezepte-teil-01.json`, `rezepte-teil-02.json` … – jede Datei
auf der Import-Seite unter „Datensatz importieren“ in die Sammlung importieren.

## B) Paketweise in einem beliebigen Chat

1. Aufteilen (entfernt Duplikate, vergibt eine Kennung pro Rezept):

       node aufteilen.js <recipes.json> <Ordner>

2. [`PROMPT.md`](PROMPT.md) plus den Inhalt von `paket-0001.json` in den Chat geben, die
   Antwort als `antwort-0001.json` in einem eigenen Ordner speichern, nächstes Paket …
3. Zusammenführen (jederzeit, auch zwischendurch):

       node zusammenfuehren.js <Ordner>/basis.json <Antwort-Ordner> rezepte.json

4. `rezepte.json` auf der Import-Seite unter „Datensatz importieren“ importieren.

Erneute Importe aktualisieren bereits importierte Rezepte (über die Kennung `id`),
statt sie doppelt anzulegen.

**Wichtig:** Die Datensatz-Dateien nicht in dieses Repository legen – die Rezepte sind
urheberrechtlich geschützt und nur für den privaten Gebrauch.
