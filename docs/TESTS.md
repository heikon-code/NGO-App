# Automatische Tests

Die Tests laufen auf GitHub von selbst:

- bei jedem Pull Request, also bevor eine Änderung live geht
- nach jeder Änderung an `main`
- jeden Donnerstagmorgen, auch wenn sich nichts geändert hat

Ergebnisse stehen unter [Actions](https://github.com/heikon-code/NGO-App/actions/workflows/tests.yml). Dort lässt sich ein Lauf mit **Run workflow** auch von Hand starten. Schlägt ein Lauf auf `main` fehl, legt GitHub ein Issue an und schickt dazu eine E-Mail.

Jeder Lauf startet eine eigene, leere Supabase-Testdatenbank mit erfundenen Namen. Die echte Datenbank des Vereins wird nie angesprochen, und es werden keine E-Mails verschickt.

## Was geprüft wird

| Ordner | Inhalt |
| --- | --- |
| `tests/einspielen` | `schema.sql` läuft auf einer leeren Datenbank, zweimal hintereinander und auf den letzten früheren Fassungen, ohne Daten zu verlieren |
| `tests/datenbank` | Registrierung, Freischaltung, Mitgliederliste, Busplätze, Warteliste, Zuteilung durch Admins, Personen ohne Konto, Abmeldeliste, gleichzeitige Buchungen, Zugriffsrechte, Inhalt der E-Mail-Aufträge |
| `tests/app` | Die App im Browser: registrieren, anmelden, Passwort vergessen, buchen, ändern, absagen, Warteliste, Verwaltung, Mitgliederliste. Das Buchen zusätzlich in Handygröße |

## Was nicht geprüft wird

- ob Brevo E-Mails wirklich zustellt
- die Einstellungen im echten Supabase-Projekt und ob dort die aktuelle `schema.sql` eingespielt ist
- iPhone und Safari

## Sommerpause

GitHub schaltet zeitgesteuerte Läufe in öffentlichen Repositories ab, wenn sich 60 Tage nichts geändert hat. Vor der neuen Saison unter Actions, **Tests** den Knopf **Enable workflow** drücken und einen Lauf von Hand starten.

## Auf dem eigenen Rechner

Nötig sind Docker, Node 22 und Python 3.

```
cd tests
npm ci
npx playwright install chromium
npm run db:start
npm test
npm run db:stop
```
