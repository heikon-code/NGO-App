# Änderungsprotokoll

Alle wichtigen Änderungen an der Vereins-App der Narrengilde Oberried 1949 e.V.
Aufbau nach [Keep a Changelog](https://keepachangelog.com/de/1.1.0/), Versionsnummern nach [Semantic Versioning](https://semver.org/lang/de/):
die erste Zahl steigt bei großen Umbauten, die zweite bei neuen Funktionen, die dritte bei Fehlerbehebungen.

Die Versionen bis 1.5.0 wurden am 29.12.2026 aus dem Verlauf des Repositorys nachgetragen.

„Datenbank“ heißt: Für diese Version muss `supabase/schema.sql` einmal im Supabase SQL Editor ausgeführt werden.

## [Unveröffentlicht]

## [1.11.2] – 2026-12-30

### Geändert
- „Ändern“ bei einer Anmeldung zeigt oben, was aktuell gebucht ist: Bus oder ohne Bus, Plätze, Kinder, Einstieg und Rückfahrt, Warteliste oder Absage mit Grund.
- Darunter lässt sich alles ändern: absagen, ohne Bus, Einstieg, Rückfahrt und Kinder. Der Knopf heißt dort „Änderung speichern“ statt „verbindlich buchen“ und zeigt „Nichts geändert“, solange nichts geändert ist. So ist klar, dass die Plätze schon gebucht sind.

## [1.11.1] – 2026-12-30

### Geändert
- Wer sich nach einer Zusage über „Wieder abmelden“ oder „Von der Warteliste nehmen“ austrägt, kann jetzt einen Grund eintragen (bei Pflichtterminen wird danach gefragt). Die Person steht dann bei den Absagen mit Grund und dem Hinweis „war angemeldet“.

## [1.11.0] – 2026-12-30 (Datenbank)

### Neu
- Einstiegsliste für den Tag der Busfahrt: Unter Verwaltung, Termin, Reiter „Einstieg“ haken Vorstand, Manager und Admins ab, wer eingestiegen ist, getrennt nach Hin- und Rückfahrt und nach Haltestelle. Oben steht, wie viele noch fehlen, auf Wunsch nur die Fehlenden. Kinder und Personen ohne App-Konto zählen mit. Mehrere Helfer können gleichzeitig abhaken, die Liste aktualisiert sich von selbst. Bei schlechtem Empfang versucht die App das Speichern erneut.

### Geändert
- Manager verwalten die App jetzt selbstständig: Sie schalten neue Registrierungen frei oder lehnen sie ab, machen Mitglieder zum Vorstand und zurück, entfernen Mitglieder, stellen die Rechte des Vorstands ein, pflegen die Mitgliederliste und löschen alte Anmeldungen.
- Manager und Admins ernennen, absetzen oder entfernen kann weiterhin nur ein Admin.
- Die E-Mails zu neuen Registrierungen und freien Busplätzen gehen jetzt an die Manager. Nur wenn es keinen Manager gibt, bekommen sie die Admins.
- Zu neuen Registrierungen gehen höchstens 10 Hinweis-Mails pro Tag raus. Alle offenen Registrierungen stehen ohnehin in der App.
- Datenschutzerklärung entsprechend angepasst.

## [1.10.0] – 2026-12-29 (Datenbank)

### Geändert
- Die Rolle „Verantwortlich“ heißt in der App jetzt „Manager“. Mitglied, Vorstand und Admin heißen weiter so.
- Die Rechte bauen aufeinander auf: Mitglied, Vorstand, Manager, Admin. Jede Rolle kann alles, was die Rolle davor kann.
- Manager dürfen jetzt immer Anmeldungen anderer ändern, Plätze zuteilen, Personen ohne Konto eintragen und Anmeldungen importieren. Bisher ging das nur für Admins.
- Manager sehen jetzt auch die Liste der Abmeldungen.
- Hinweise und Datenschutzerklärung entsprechend angepasst.

## [1.9.1] – 2026-12-29

### Geändert
- Die Mitgliederliste für die automatische Freischaltung steht jetzt im Reiter Import/Export der Verwaltung, nicht mehr bei den Mitgliedern.
- Im Reiter Mitglieder steht die Mitgliederübersicht mit der Suche jetzt ganz oben, neue Registrierungen und Einstellungen folgen darunter.

## [1.9.0] – 2026-12-29

### Geändert
- Verwaltung: „Neuer Termin“ ist kein eigener Reiter mehr, sondern ein Knopf „+ Neuer Termin“ oben im Reiter „Termine“.
- Die Reiter der Verwaltung überlappen auf schmalen Handys nicht mehr, sie brechen bei Bedarf in eine zweite Zeile um.
- Ist der Server kurz überlastet, etwa wenn sich viele gleichzeitig anmelden oder registrieren, wartet die App einen Moment und versucht es automatisch noch einmal. Die Eingaben bleiben erhalten.
- Verständliche Hinweise, wenn eine feste Grenze erreicht ist, zum Beispiel zu viele E-Mails in einer Stunde.

## [1.8.0] – 2026-12-29 (Datenbank)

### Neu
- Verwaltung, Reiter „Import/Export“: alle Anmeldungen als CSV-Datei für Excel herunterladen und eine Anmeldeliste im selben Format einlesen. Vor dem Import zeigt die App eine Vorschau mit Fehlern und Personen ohne Konto. Der Import verschickt keine E-Mails, legt niemanden doppelt an und meldet niemanden wieder an, der selbst abgesagt hat.
- Personen ohne Konto heißen jetzt „nicht registriert“. Stehen sie mit E-Mail-Adresse in der Liste und registrieren sich später, wandern ihre Anmeldungen beim Freischalten automatisch zu ihrem Konto.

## [1.7.0] – 2026-12-29 (Datenbank)

### Neu
- Neue Rolle „Vorstand“: sieht die Verwaltung mit Teilnehmerlisten, Busplanung und verborgenen Terminen, kann dort aber nichts ändern. Auch die Liste der Abmeldungen sieht der Vorstand. Für die eigenen Fahrten meldet sich der Vorstand wie jedes Mitglied an und ab.
- Admins stellen unter Verwaltung, Mitglieder ein, was der Vorstand zusätzlich darf: Termine anlegen, bearbeiten und freigeben sowie Anmeldungen ändern, Plätze zuteilen und Personen ohne Konto eintragen. Anfangs ist beides aus.
- Rollen vergeben Admins jetzt über eine Auswahl pro Mitglied: Mitglied, Vorstand, Verantwortlich oder Admin. Die eigene Rolle kann niemand selbst ändern, so bleibt immer ein Admin.

## [1.6.0] – 2026-12-29 (Datenbank)

### Neu
- Termine lassen sich verborgen anlegen. Mitglieder sehen und buchen sie erst, wenn ein Verantwortlicher sie in der Verwaltung mit „Für Mitglieder freigeben“ freischaltet. Verborgene Termine tragen in der Verwaltung das Schild „Verborgen“. Vorhandene Termine bleiben sichtbar.
- Hinweis im Terminformular, dass ein nachträglich verborgener Termin auch für bereits Angemeldete verschwindet.
- Dieses Änderungsprotokoll.

### Behoben
- Ändert ein Admin bei einem Mitglied mit wartendem Kind nur die Haltestelle, geht keine Nachrück-E-Mail mehr raus.

## [1.5.0] – 2026-12-28

### Neu
- Suchfeld in der Teilnehmerliste eines Termins.
- „Meine Fahrten“: Absagen stehen ganz unten, durch eine Linie klar getrennt.

### Geändert
- Neue Fassungen der App kommen beim nächsten Öffnen sofort an. Vorher konnte der Browser die alte Fassung bis zu 10 Minuten zeigen. Offline funktioniert die App weiter.

## [1.4.0] – 2026-12-28

### Neu
- Filter „Für Hästräger“ und „Für Guggis“ für alle Mitglieder. Veranstaltungen im Ort erscheinen in beiden.

### Geändert
- Das hellgrüne Datumsfeld kennzeichnet jetzt eigene Veranstaltungen im Ort statt Pflichttermine. Pflichttermine erkennt man am Schild „Pflicht“.

### Entfernt
- Liste „Noch keine Antwort“ im Reiter „Teilnehmer“.

## [1.3.0] – 2026-12-28 (Datenbank)

### Geändert
- Weniger E-Mails: Mitglieder bekommen rund um Termine nur noch eine E-Mail, wenn sie oder ihr wartendes Kind von der Warteliste nachrücken. Keine E-Mail mehr bei Buchung, Warteliste, Absage oder Änderungen durch Admins. Unverändert bleiben Bestätigungslink, „Passwort vergessen“, Registrierung und Freischaltung sowie der Hinweis an Admins bei einem freien Platz.

### Entfernt
- Zähler „offen“ (Mitglieder ohne Rückmeldung) in der Terminliste der Verwaltung und in den Kacheln beim Termin.

## [1.2.1] – 2026-12-28 (Datenbank)

### Sicherheit
- Ergebnisse einer Sicherheitsprüfung eingearbeitet: zusätzlicher Schutz im Browser, strengere Prüfung von Eingaben und Obergrenzen für automatische E-Mails.
- Mitglieder entfernen und Rollen vergeben dürfen nur noch Admins.

## [1.2.0] – 2026-12-28 (Datenbank)

### Neu
- Weiteres Kind bei vollem Bus: Die bestehende Buchung bleibt fest, nur das zusätzliche Kind kommt auf die Warteliste.
- „Meine Fahrten“ zeigt bestätigte Plätze und wartende Kinder getrennt. Termine, bei denen man nur auf der Warteliste steht, sind ausgegraut.
- Admins ändern jede Anmeldung direkt in der Teilnehmerliste: Kinder, Haltestellen, Warteliste, „fährt privat“ oder abmelden.
- Admins tragen Personen ohne App-Konto mit Namen ein. Sie zählen im Bus mit, bekommen keine E-Mails und werden zum Saisonende gelöscht.
- Warteliste mit Datum und Uhrzeit, wer am längsten wartet, steht oben.

### Geändert
- Kein automatisches Nachrücken mehr: Wird ein Platz frei und jemand wartet, bekommen die Admins eine E-Mail und teilen den Platz zu. Offene Platzangebote wurden wieder zu normalen Wartelistenplätzen.
- Datenschutzerklärung: Satz zum Vertrag mit den Dienstleistern entfernt, bis die Klärung abgeschlossen ist.

## [1.1.0] – 2026-12-28 (Datenbank)

### Neu
- Anzahl der Kinder unter 16 im Profil, als Obergrenze für die Busanmeldung.
- Zusätzliche Bus-Haltestellen pro Termin, von Admins beim Anlegen oder Bearbeiten hinzuzufügen.
- Liste der Absagen pro Termin, für Admins mit dem Hinweis, wer vorher angemeldet war.
- Automatische Tests für Datenbank und App, bei jeder Änderung und wöchentlich.

### Behoben
- Mehrere kleinere Fehler, die die neuen Tests gefunden haben.

## [1.0.0] – 2026-12-28 (Datenbank)

Erste Fassung im echten Betrieb unter https://heikon-code.github.io/NGO-App/.

### Neu
- Termine der Fasnacht 2027 mit Ort, Zeiten, Bus, Haltestellen, Hinweisen zu Maske und U18.
- Busanmeldung mit Haltestelle, Kindern und Warteliste, Zusage ohne Bus, Absage mit Grund.
- Registrierung in zwei Schritten mit Bestätigungslink, Anmeldung mit Passwort, „Passwort vergessen“.
- Freischaltung durch Admins, automatisch für Adressen auf der Mitgliederliste (Einfügen aus Excel oder CSV-Datei).
- Verwaltung für Verantwortliche: Termine anlegen und bearbeiten, Teilnehmer, Busplanung pro Haltestelle, Liste für den Busfahrer, Mitglieder.
- E-Mails über Brevo, Datenbank und Anmeldung bei Supabase in Frankfurt.
- Installierbar als App auf dem Handy, funktioniert auch bei Funkloch.
- Datenschutzhinweise, Löschung des eigenen Kontos, Löschen der Saisondaten.
- Verständliche Meldung, wenn die Datenbank in der Sommerpause ruht.

### Geändert
- Anmeldung per E-Mail-Link ohne Passwort wieder entfernt, wegen der begrenzten Zahl an E-Mails.

## [0.2.0] – 2026-12-17

### Neu
- Klickbarer Prototyp im Design der Vereinswebseite.

## [0.1.0] – 2026-12-08

### Neu
- Erster klickbarer Prototyp mit Busanmeldung, Warteliste, Mitgliederverwaltung und Datenschutz, dazu die Anforderungen.
