# E-Mail-Vorlagen für Supabase (Authentication → Emails → Templates)

Jeweils Betreff und Text ersetzen. `{{ .ConfirmationURL }}` bitte genau so stehen lassen.

## Confirm signup

Betreff: `Registrierung bei der Narrengilde-App bestätigen`

```html
<h2>Fast geschafft!</h2>
<p>Tippe auf den Link, um deine E-Mail-Adresse zu bestätigen und deine Registrierung abzuschließen:</p>
<p><a href="{{ .ConfirmationURL }}">Registrierung abschließen</a></p>
<p>Wenn du dich nicht registriert hast, kannst du diese E-Mail ignorieren.</p>
<p>Narrengilde Oberried 1949 e.V.</p>
```

## Magic link

Betreff: `Dein Anmelde-Link für die Narrengilde-App`

```html
<h2>Anmelden</h2>
<p>Tippe auf den Link, um dich anzumelden. Er gilt eine Stunde und nur einmal:</p>
<p><a href="{{ .ConfirmationURL }}">Jetzt anmelden</a></p>
<p>Wenn du keinen Link angefordert hast, kannst du diese E-Mail ignorieren.</p>
<p>Narrengilde Oberried 1949 e.V.</p>
```

## Reset password

Betreff: `Neues Passwort für die Narrengilde-App`

```html
<h2>Passwort zurücksetzen</h2>
<p>Tippe auf den Link, um ein neues Passwort festzulegen:</p>
<p><a href="{{ .ConfirmationURL }}">Neues Passwort festlegen</a></p>
<p>Wenn du das nicht angefordert hast, kannst du diese E-Mail ignorieren. Dein Passwort bleibt dann unverändert.</p>
<p>Narrengilde Oberried 1949 e.V.</p>
```
