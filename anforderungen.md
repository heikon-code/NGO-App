# Vereins-App Narrengilde Oberried: Anforderungen (Stand 08.12.2026)

## Festgelegt
- Browser-App (HTML5), aufs Handy installierbar. Ziel: live bis 31.12.2026.
- Mitglieder melden sich an (Login per E-Mail-Link) und sehen jede Veranstaltung als eigenen Kasten: Datum, Beginn, Ort, Häs/Guggis, Maske, U18, Pflicht, Abfahrt, Rückfahrt, freie Plätze.
- Termine kommen aus dem Veranstaltungskalender Fasnacht 2027.
- Busanmeldung per Button, mit Einstieg (Haltestellen 1–3), Ausstieg (Haltestellen 1–4) und bei zwei Fahrten die Wahl der Fahrt.
- Nach jeder Anmeldung und Abmeldung kommt eine klare Bestätigung.
- Anmeldung ohne Bus ("Ich komme ohne Bus" oder "Ich komme nicht") ist auch möglich.
- Die Busplätze legt der Admin pro Veranstaltung fest.
- Kinder können mit angemeldet werden, jedes Kind zählt als eigener Platz.
- Warteliste: Ist der Bus voll, kann man sich auf die Warteliste setzen. Wird ein Platz frei, bekommt die erste Person ein Angebot und hat 1 Tag Zeit, es anzunehmen oder freizugeben. Danach geht es an die nächste Person.
- Benachrichtigung über einen freien Platz per E-Mail und Handy-Mitteilung.
- Verantwortliche sehen Teilnehmerlisten, Busplanung pro Haltestelle, Warteliste, Absagen und offene Antworten. Sie können Termine anlegen, bearbeiten und löschen.

## Datenschutz (DSGVO)
- Datensparsamkeit: gespeichert werden nur Name, E-Mail, Rolle, Gruppe und die Anmeldungen (Bus, Haltestelle, Anzahl Kinder, keine Kindernamen).
- Namen der Teilnehmer sehen nur Verantwortliche. Mitglieder sehen nur die Anzahl.
- Datenbank (Supabase) in der EU (Frankfurt), mit Auftragsverarbeitungsvertrag (AVV/DPA), den Supabase anbietet.
- Hosting der App möglichst in der EU, z. B. auf dem bestehenden Webspace der Narrengilde (Subdomain wie app.narrengilde-oberried.de) statt GitHub Pages.
- Keine externen Dienste beim Laden der Seite: Schriften und Bilder liegen bei der App selbst (keine Google-Fonts-Einbindung), kein Tracking, keine Werbung, nur technisch notwendige Speicherung.
- Handy-Mitteilungen nur nach ausdrücklicher Zustimmung im Gerät. Die Nachricht selbst enthält keine persönlichen Daten.
- Mitglieder können ihre Daten einsehen und ihr Konto löschen lassen. Anmeldedaten werden nach der Saison gelöscht (Vorschlag: 30. April).
- Datenschutzerklärung und Impressum in der App. Vorlage erstelle ich, prüfen sollte sie der Vorstand bzw. die/der Datenschutzbeauftragte des Vereins.
- Eintrag ins Verzeichnis von Verarbeitungstätigkeiten des Vereins (Aufgabe des Vorstands).

## Noch offen
- Pflichttermine: Muss man bei einer Absage einen Grund angeben?
- Gruppen: Sollen Hästräger und Guggis nur die Termine sehen, die für sie gelten?
- U18: Muss eine Begleitperson angegeben werden?
- Kinder: Bei welchen Terminen dürfen Kinder mitgenommen werden?
- Gibt es einen Anmeldeschluss, z. B. für die Busbestellung?
- Hosting: Haben wir Zugang zum Webspace der Vereinswebsite?
- Was war mit "Desweiteren wird, …" gemeint?
