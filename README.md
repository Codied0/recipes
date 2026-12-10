# Rezeptmanager

Rezepte per KI-Importdatei anlegen und auf jedem Gerät (vor allem Handy) ansehen.

- **Webseite:** GitHub Pages (Ordner `docs/`)
- **Datenbank, Login und Fotos:** Supabase
- **Ansehen:** für alle, ohne Login
- **Importieren, Fotos und Löschen:** nur dein Account

## Einrichtung

### 1. Supabase

1. Auf <https://supabase.com> ein kostenloses Projekt anlegen.
   Als Region eine in der EU wählen, z. B. Frankfurt.
2. **SQL Editor** → **New query**: den Inhalt von [`supabase/schema.sql`](supabase/schema.sql)
   einfügen und auf **Run** klicken. Damit sind Tabellen, Zugriffsregeln, Import-Funktion
   und Foto-Speicher angelegt.
3. **Authentication** → **Users** → **Add user** → **Create new user**: deine E-Mail und ein
   sicheres Passwort eingeben und **Auto Confirm User** anhaken.
4. Wieder im **SQL Editor** dich als Admin eintragen (E-Mail anpassen):
   ```sql
   insert into public.admins (user_id)
   select id from auth.users where email = 'deine@email.de'
   on conflict do nothing;
   ```
5. **Authentication** → **Sign In / Providers**: **Allow new users to sign up** ausschalten.
   Fremde könnten zwar sowieso nichts ändern, so kann sich aber auch niemand registrieren.
6. **Project Settings** → **API Keys**: die Project-URL und den **publishable key**
   (bei älteren Projekten: **anon public**) kopieren.

### 2. Konfiguration

Beide Werte in [`docs/js/config.js`](docs/js/config.js) eintragen.

> Der publishable/anon key darf öffentlich in der Webseite stehen, die Datenbank schützt
> sich über ihre Zugriffsregeln selbst. Den **secret**- bzw. **service_role**-Key niemals
> eintragen oder hochladen!

### 3. GitHub Pages

1. Den Projektordner ins Repository hochladen, also `docs/`, `supabase/` und `README.md`.
2. Im Repository: **Settings** → **Pages** → **Source:** *Deploy from a branch* →
   **Branch:** `main`, Ordner **`/docs`** → **Save**.
3. Nach 1–2 Minuten ist die Seite unter `https://<benutzername>.github.io/<repository>/`
   erreichbar.

### 4. Supabase wach halten (empfohlen)

Kostenlose Supabase-Projekte werden nach 7 Tagen ohne Zugriffe pausiert. Wenn die Seite
selten genutzt wird, hält ein GitHub-Workflow das Projekt wach, der die Datenbank zweimal
pro Woche kurz anfragt (Datei `.github/workflows/supabase-keepalive.yml`, noch nicht
angelegt). Damit er funktioniert:

1. Im Repository **Settings** → **Secrets and variables** → **Actions** →
   **New repository secret** wählen.
2. `SUPABASE_URL` und `SUPABASE_KEY` anlegen, mit denselben Werten wie in `config.js`.

Ein pausiertes Projekt lässt sich im Supabase-Dashboard auch jederzeit per Klick wieder
starten.

## Benutzung

**Tipp fürs Handy:** Im Browser „Zum Startbildschirm hinzufügen“ wählen. Dann startet die
Seite wie eine App.

**Anmelden:** Unten auf der Seite auf **Anmelden** tippen. Die Anmeldung bleibt auf dem
Gerät gespeichert.

**Rezepte importieren:**

1. Auf der Import-Seite **Prompt kopieren** und in eine KI einfügen.
2. Das Rezept dazuschreiben: Text, Link oder Foto aus dem Kochbuch.
3. Die Antwort der KI einfügen und **Importieren** drücken.

**Rezept ändern:** Auf der Rezeptseite **Export** wählen, die Datei der KI mit dem
Änderungswunsch geben und das Ergebnis wieder importieren. Ein Rezept mit gleichem Titel
wird überschrieben, das Foto bleibt erhalten.

## Import-Format

Beschrieben in [`docs/import-format/`](docs/import-format/):

| Datei | Inhalt |
| --- | --- |
| `KI-Prompt.md` | fertiger Prompt für die KI |
| `rezept-import.schema.json` | genaue Definition (JSON Schema), danach prüft die Seite vor dem Import |
| `beispiel.json` | Beispiel mit zwei Rezepten |

## Aufbau

| Pfad | Inhalt |
| --- | --- |
| `docs/` | die Webseite: HTML, CSS, JavaScript |
| `docs/js/config.js` | Supabase-Verbindung |
| `supabase/schema.sql` | Tabellen, Zugriffsregeln, Import-Funktion, Foto-Speicher |
