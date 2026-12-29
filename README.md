# NGO-App: Vereins-App der Narrengilde Oberried

Browser-App (HTML5, installierbar aufs Handy) für die An- und Abmeldung zu den Fasnet-Terminen mit Busplanung.

## Aufbau
- `index.html`, `css/app.css`, `js/app.js`: die App (reines HTML, CSS und JavaScript, kein Build-Schritt)
- `js/config.js`: Supabase-Adresse und öffentlicher Schlüssel, Haltestellen, Angaben fürs Impressum
- `js/vendor/supabase-2.120.0.js`: Supabase-Bibliothek, lokal eingebunden (keine fremden Server beim Laden)
- `manifest.webmanifest`, `sw.js`, `icons/`: installierbar als App auf dem Startbildschirm
- `supabase/schema.sql`: Datenbank mit Zugriffsregeln, Platzvergabe, Warteliste, Freischaltung und E-Mails
- `supabase/termine-2027.sql`: Termine aus dem Veranstaltungskalender 2027
- `docs/EINRICHTUNG.md`: Schritt-für-Schritt-Einrichtung (Supabase, Brevo, erste Anmeldung)
- `docs/TESTS.md`, `tests/`: automatische Tests, laufen auf GitHub bei jeder Änderung und wöchentlich
- `prototyp/`: klickbarer Prototyp mit Beispieldaten
- `anforderungen.md`: festgelegte Anforderungen und offene Fragen

## Technik
- Daten und Anmeldung: Supabase (Frankfurt), Anmeldung per Passwort oder E-Mail-Link
- E-Mails: Brevo (EU)
- Hosting: GitHub Pages, ein Wechsel (z. B. Cloudflare Pages, eigene Domain) ist ohne Codeänderung möglich

Im Repository stehen keine Geheimnisse und keine Mitgliederdaten.

Änderungen pro Version stehen in [CHANGELOG.md](CHANGELOG.md).
