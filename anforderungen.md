# Vereins-App Narrengilde Oberried: Anforderungen (Stand 08.12.2026)

## Festgelegt
- Browser-App (HTML5), aufs Handy installierbar. Ziel: live bis 31.12.2026.
- Mitglieder melden sich an (Login per Passwort oder E-Mail-Link) und sehen jede Veranstaltung als eigenen Kasten: Datum, Beginn, Ort, Häs/Guggis, Maske, U18, Pflicht, Abfahrt, Rückfahrt, freie Plätze.
- Termine kommen aus dem Veranstaltungskalender Fasnacht 2027.
- Busanmeldung per Button, mit Einstieg (Haltestellen 1–3), Ausstieg (Haltestellen 1–4) und bei zwei Fahrten die Wahl der Fahrt.
- Nach jeder Anmeldung und Abmeldung kommt eine klare Bestätigung in der App (keine E-Mail).
- Anmeldung ohne Bus ("Ich komme ohne Bus" oder "Ich komme nicht") ist auch möglich.
- Die Busplätze legt der Admin pro Veranstaltung fest.
- Kinder können mit angemeldet werden, jedes Kind zählt als eigener Platz.
- Warteliste: Ist der Bus voll (oder warten schon andere), kommt man auf die Warteliste. Wer am längsten wartet, steht oben, mit Datum und Uhrzeit. Es rückt niemand automatisch nach: Wird ein Platz frei und jemand wartet, bekommen die Admins eine E-Mail und teilen den Platz in der App zu. Das ist sofort eine feste Buchung, das Mitglied bekommt eine E-Mail.
- Weiteres Kind bei vollem Bus: Die bestehende Buchung bleibt fest, nur das zusätzliche Kind kommt ans Ende der Warteliste. „Meine Fahrten“ zeigt bestätigte Plätze und wartende Kinder getrennt, Termine, bei denen man nur auf der Warteliste steht, sind ausgegraut.
- Admins können bei jedem Termin jedes Mitglied direkt ändern (Kinder, Haltestellen, Warteliste, fährt privat, abmelden) und Personen ohne App-Konto mit Namen eintragen. Diese zählen im Bus mit, bekommen keine E-Mails und werden mit dem Saisonende gelöscht.
- E-Mails an Mitglieder rund um Termine nur beim Nachrücken von der Warteliste (auch für ein wartendes Kind). Keine E-Mail bei Buchung, Warteliste, Absage oder Änderung durch Admins. Weiterhin per E-Mail: Bestätigungslink, Passwort vergessen, Registrierung und Freischaltung, Hinweis an Admins bei freiem Platz.
- Verantwortliche sehen Teilnehmerlisten, Busplanung pro Haltestelle, Warteliste, Absagen und offene Antworten. Sie können Termine anlegen, bearbeiten und löschen. Mitglieder entfernen und Rollen vergeben können nur Admins, also wer auch Registrierungen freischaltet.

## Datenschutz (DSGVO)
- Datensparsamkeit: gespeichert werden nur Name, E-Mail, Rolle, Gruppe und die Anmeldungen (Bus, Haltestelle, Anzahl Kinder, keine Kindernamen).
- Namen der Teilnehmer sehen nur Verantwortliche. Mitglieder sehen nur die Anzahl.
- Datenbank (Supabase) in der EU (Frankfurt). Ein Vertrag zur Auftragsverarbeitung (AVV/DPA) mit Supabase und Brevo ist noch abzuschließen (Klärung läuft).
- Hosting der App möglichst in der EU, z. B. auf dem bestehenden Webspace der Narrengilde (Subdomain wie app.narrengilde-oberried.de) statt GitHub Pages.
- Keine externen Dienste beim Laden der Seite: Schriften und Bilder liegen bei der App selbst (keine Google-Fonts-Einbindung), kein Tracking, keine Werbung, nur technisch notwendige Speicherung.
- Handy-Mitteilungen nur nach ausdrücklicher Zustimmung im Gerät. Die Nachricht selbst enthält keine persönlichen Daten.
- Mitglieder können ihre Daten einsehen und ihr Konto löschen lassen. Anmeldedaten werden nach der Saison gelöscht (Vorschlag: 30. April).
- Datenschutzerklärung und Impressum in der App. Vorlage erstelle ich, prüfen sollte sie der Vorstand bzw. die/der Datenschutzbeauftragte des Vereins.
- Eintrag ins Verzeichnis von Verarbeitungstätigkeiten des Vereins (Aufgabe des Vorstands).

## Registrierung und Freischaltung (ergänzt 23.12.)
- Registrierung in zwei Schritten: 1. E-Mail-Adresse eingeben, die App schickt einen Bestätigungs-Link. 2. Über den Link Name, Gruppe und Passwort ergänzen und den Datenschutzhinweisen zustimmen.
- Anmeldung mit E-Mail und Passwort (funktioniert mit Passwortmanagern wie dem von Google). Dazu "Passwort vergessen" per E-Mail-Link. Den Anmelde-Link ohne Passwort gibt es nicht mehr (entschieden 28.12.), damit das Tageslimit für E-Mails nicht durch häufige Anmeldungen aufgebraucht wird.
- Die App prüft bei jeder Anmeldung, ob die E-Mail registriert und freigeschaltet ist.
- Bei jeder neuen Registrierung bekommt der Admin eine E-Mail. Vorerst ist das nur Heiko.
- Erst nach der Freischaltung durch den Admin kann sich die Person anmelden.
- Kinder unter 16 (ergänzt 28.12.): Bei der Registrierung gibt jedes Mitglied die Anzahl seiner Kinder unter 16 an (nur die Zahl). Mehr Kinder kann es bei einem Termin nicht mit anmelden, auch die Datenbank prüft das. Änderbar im Profil. Wer noch nichts angegeben hat, wird bei der Busanmeldung aufs Profil verwiesen. Bestehende Buchungen mit mehr Kindern bleiben gültig.
- Automatische Freischaltung (ergänzt 23.12.): Der Admin hinterlegt die Mitgliederliste (Vorname, Nachname, E-Mail) in der App unter Verwaltung, Import/Export (aus Excel kopieren und einfügen oder als CSV-Datei hochladen, auch deutsches Excel mit Semikolon und Umlauten). Steht die bestätigte E-Mail-Adresse einer Registrierung auf der Liste, ist die Person sofort freigeschaltet und bekommt eine E-Mail. Sonst entscheidet der Admin wie bisher. Offene Registrierungen, die nachträglich auf die Liste kommen, werden beim Hochladen ebenfalls freigeschaltet. Die Liste liegt nur in der geschützten Datenbank, nicht im Repository, und nur Admins sehen sie. Der Registrierungslink wird über die WhatsApp-Community verteilt.
- Erweiterbar: Der Admin kann weiteren Verantwortlichen das Recht "Schaltet Registrierungen frei" geben. Diese bekommen dann ebenfalls die E-Mails und können freischalten. Beim Freischalten wird die Rolle festgelegt (Mitglied oder Verantwortlich).
- Die Person bekommt eine E-Mail, sobald sie freigeschaltet ist. Eine abgelehnte Registrierung wird gelöscht.
- Zusätzlich können Verantwortliche Mitglieder weiterhin direkt einladen.

## Sichtbarkeit (ergänzt 23.12.)
- Die App ist öffentlich im Internet erreichbar, eventuell unter einer eigenen Domain.
- Der Quellcode (Repository) ist nicht öffentlich.
- Das passt nicht zu GitHub Pages im kostenlosen Tarif (dort muss das Repository öffentlich sein). Die Wahl des Hosters ist deshalb wieder offen (Vorschlag: Cloudflare Pages).

## Liste der Abmeldungen (ergänzt 28.12.)
- Unter Verwaltung, Abmeldungen sehen nur Admins, welche Mitglieder angemeldet waren und sich wieder abgemeldet haben, mit Termin und Zeitpunkt. Wer von Anfang an abgesagt hat, steht nicht darin. Weitere Auswertungen gibt es bewusst nicht.
- Im Termin selbst zeigt der Reiter "Absagen" alle Absagen mit Anzahl. Admins sehen dort zusätzlich, wer vorher angemeldet war und wann die Abmeldung kam.
- Gespeichert wird pro Mitglied und Termin höchstens ein Eintrag mit dem Zeitpunkt. Meldet sich die Person wieder an, verschwindet er. Gelöscht wird nach der Saison zusammen mit den Anmeldungen.

## Noch offen
- Pflichttermine: Muss man bei einer Absage einen Grund angeben?
- Gruppen: Sollen Hästräger und Guggis nur die Termine sehen, die für sie gelten?
- U18: Muss eine Begleitperson angegeben werden?
- Kinder: Bei welchen Terminen dürfen Kinder mitgenommen werden?
- Gibt es einen Anmeldeschluss, z. B. für die Busbestellung?
- Hosting: Haben wir Zugang zum Webspace der Vereinswebsite?
- Was war mit "Desweiteren wird, …" gemeint?

## Zusätzliche Haltestellen pro Termin (ergänzt 28.12.)
- Beim Anlegen oder Bearbeiten eines Termins können Verantwortliche zusätzliche Haltestellen ergänzen (Name und Abfahrt in Minuten vor oder nach der Abfahrtszeit). Sie gelten für Hin- und Rückfahrt dieses Termins.
- Die festen Haltestellen bleiben wie bisher. Zusätzliche Haltestellen werden nie gelöscht, nur ausgeblendet. Ausblenden geht erst, wenn niemand mehr dort gebucht ist (prüft auch die Datenbank).
- Buslisten, kopierte Listen, Bestätigungsseite und Nachrück-E-Mail zeigen die Namen der Haltestellen.
