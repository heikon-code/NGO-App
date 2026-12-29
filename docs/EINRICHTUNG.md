# Einrichtung der Vereins-App

Diese Anleitung führt einmalig durch die Einrichtung. Dauer: etwa 30 Minuten.
Geheime Angaben (Passwörter, SMTP-Schlüssel, API-Schlüssel) trägst du nur direkt bei Supabase und Brevo ein, nie im Chat und nie im Repository.

## 1. Brevo (E-Mail-Versand)

1. Bei [brevo.com](https://www.brevo.com) anmelden.
2. **Absender bestätigen:** Oben rechts auf deinen Namen, dann **Senders, Domains & Dedicated IPs** → **Senders** → **Add a sender**. Deine E-Mail-Adresse und als Name „Narrengilde Oberried“ eintragen. Brevo schickt dir eine Bestätigungs-E-Mail, den Link darin anklicken.
3. **SMTP-Schlüssel erstellen:** Zahnrad → **SMTP & API** → Reiter **SMTP** → **Generate a new SMTP key**, Name „Supabase“. Den Schlüssel und den angezeigten **Login** kurz in einem Notizfenster bereithalten (für Schritt 2.5).
4. **API-Schlüssel erstellen:** Gleiche Seite, Reiter **API Keys** → **Generate a new API key**, Name „Vereins-App“. Den Schlüssel bereithalten (für Schritt 2.6).

## 2. Supabase (Datenbank und Anmeldung)

1. In deinem Projekt **ngo-app** (Region Frankfurt) links auf **SQL Editor** → **New query**.
2. Den kompletten Inhalt von [`supabase/schema.sql`](../supabase/schema.sql) hineinkopieren und auf **Run** klicken. Am Ende muss „Success“ stehen.
3. Neue Abfrage, den Inhalt von [`supabase/termine-2027.sql`](../supabase/termine-2027.sql) hineinkopieren, **Run**. Damit sind die Termine 2027 drin (Busplätze zunächst 50, änderbar in der App).
4. **Absender und E-Mail-Schlüssel hinterlegen:** Neue Abfrage, folgende zwei Zeilen einfügen, die Platzhalter ersetzen und **Run**:

   ```sql
   update public.settings set value = 'DEINE-ABSENDER-ADRESSE' where key = 'sender_email';
   select vault.create_secret('DEIN-BREVO-API-SCHLÜSSEL', 'brevo_api_key');
   ```

   Danach den Text im Editor wieder löschen. Der Schlüssel liegt jetzt verschlüsselt im Supabase Vault.
5. **E-Mails für Anmeldung und Registrierung:** Links **Authentication** → **Emails** → **SMTP Settings** → **Enable custom SMTP** einschalten:
   - Sender email: deine bei Brevo bestätigte Adresse
   - Sender name: Narrengilde Oberried
   - Host: `smtp-relay.brevo.com`, Port: `587`
   - Username: der Login vom SMTP-Reiter bei Brevo
   - Password: der SMTP-Schlüssel
   - **Save**
6. **Adresse der App eintragen:** **Authentication** → **URL Configuration**:
   - Site URL: `https://heikon-code.github.io/NGO-App/`
   - Redirect URLs: dieselbe Adresse hinzufügen (später auch die eigene Domain)
7. **Anmeldung per E-Mail:** **Authentication** → **Sign In / Providers** → **Email**: eingeschaltet lassen, „Confirm email“ an, minimale Passwortlänge 8.
8. **E-Mail-Texte auf Deutsch (empfohlen):** **Authentication** → **Emails** → **Templates**. Die Texte stehen in [`docs/email-vorlagen.md`](email-vorlagen.md).
9. **Verbindungsdaten für die App:** **Project Settings** → **API Keys** (bzw. **API**). Die **Project URL** und den **Publishable key** (oder „anon public“) kopieren und Claude schicken. Diese beiden Angaben sind öffentlich und dürfen in der App stehen. Den **Secret key** bzw. „service_role“ bitte nie weitergeben.

## 3. Erste Anmeldung: du wirst Admin

Das allererste Konto wird automatisch Admin (aktiv, verantwortlich, schaltet Registrierungen frei).
Deshalb registrierst du dich als Erster, bevor du den Link an andere schickst:

1. App öffnen, **Jetzt registrieren**, E-Mail eingeben.
2. Link in der E-Mail antippen, Name, Gruppe und Passwort festlegen.
3. Du bist sofort drin und siehst unten **Verwaltung**.

## 4. Mitglieder einladen

Damit du nicht alle einzeln freischalten musst: Unter **Verwaltung → Import/Export → Mitgliederliste für die Freischaltung** in Excel die Spalten Vorname, Nachname und E-Mail markieren, kopieren und einfügen, dann **Liste ersetzen**. Alternativ in Excel über Datei, Speichern unter, „CSV (Trennzeichen-getrennt)“ speichern und mit **CSV-Datei auswählen** hochladen. Wer sich mit einer dieser Adressen registriert, ist sofort freigeschaltet. Die Liste bitte nur dort einfügen, nicht in den Chat und nicht ins Repository.

Unter **Verwaltung → Mitglieder → Link zur App kopieren** den Link z. B. per WhatsApp verschicken.
Jede neue Registrierung kommt bei den Managern per E-Mail an (gibt es noch keinen Manager, bei dir) und wird unter Verwaltung → Mitglieder freigeschaltet oder abgelehnt.
Manager und weitere Admins: Unter Verwaltung → Mitglieder bei der Person die Rolle „Manager“ oder „Admin“ wählen. Das kann nur ein Admin. Manager verwalten danach alles andere selbst. Die Rollen heißen Mitglied, Vorstand (Verwaltung nur ansehen), Manager und Admin.

## Hoster wechseln oder eigene Domain

Die App besteht nur aus Dateien und braucht keine Anpassung im Code. Bei einem Wechsel (z. B. zu Cloudflare Pages oder einer eigenen Domain):

1. Die neue Adresse in Supabase unter **URL Configuration** als Site URL und Redirect URL eintragen.
2. In `supabase/schema.sql` bzw. per SQL `update public.settings set value = 'NEUE-ADRESSE' where key = 'app_url';` (für den Link in den E-Mails).
3. In `js/config.js` beim Impressum den Hoster anpassen.

## Nach der Saison

In der Datenschutzerklärung steht, dass Anmeldungen, Personen ohne Konto und die Liste der Abmeldungen nach der Saison gelöscht werden. Dazu im SQL Editor als Admin ausführen (Datum anpassen):

```sql
delete from public.signups s using public.events e where e.id = s.event_id and e.date < '2027-04-30';
delete from public.cancellations c using public.events e where e.id = c.event_id and e.date < '2027-04-30';
delete from public.guests g using public.events e where e.id = g.event_id and e.date < '2027-04-30';
```
