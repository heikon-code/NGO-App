# NGO-App: Vereins-App der Narrengilde Oberried

Browser-App (HTML5, installierbar aufs Handy) für die An- und Abmeldung zu den Fasnet-Terminen.

## Stand
- `index.html`: klickbarer Prototyp im neuen Design (Login per E-Mail-Link, Termine mit Bus-Status, Busanmeldung mit Haltestellen und Kindern, Bestätigung, Wartelisten-Angebot, Verwaltung mit Busplanung). Beispieldaten, speichert nur im eigenen Browser.
- `logo.png`: Vereinslogo
- `fonts/`: Barlow Condensed und Inter (SIL Open Font License), lokal eingebunden statt über Google Fonts

Testlink: https://heikon-code.github.io/ngo-app/

## Geplante Technik
- Oberfläche: eine Web-App (PWA), gehostet über GitHub Pages
- Daten und Anmeldung: Supabase (Gratis-Tarif), Login per E-Mail-Link ohne Passwort

## Funktionen (MVP)
- Terminliste nach Wochen, An-/Abmeldung mit einem Klick
- Anzahl Kinder bei Terminen, an denen Kinder mitkommen können
- Übersicht für Verantwortliche (Zusagen, Kinder, offene Antworten, Liste kopieren)
- Termine anlegen, bearbeiten, löschen
- `anforderungen.md`: festgelegte Anforderungen und offene Fragen
