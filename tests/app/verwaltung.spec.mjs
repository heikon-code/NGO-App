import { abmelden, anmelden, dialog, expect, inTagen, karte, reiter, test } from '../hilfe/app.mjs';

const admin = echt => echt.konto('Heidi Admin', { role: 'verantwortlich', approver: true });

test('Termin anlegen, ändern und löschen', async ({ page, echt }) => {
  await anmelden(page, await admin(echt));
  await reiter(page, 'Verwaltung').click();
  await page.getByRole('button', { name: 'Neuer Termin' }).click();
  await page.getByLabel('Veranstaltung').fill('Zunftabend <Test>');
  await page.getByLabel('Datum').fill(inTagen(40));
  await page.getByLabel('Beginn').fill('19:30');
  await page.getByLabel('Bus Hinfahrt').fill('10.15 & 11:00');
  await page.getByLabel('Bus Rückfahrt').fill('17:30 & 23:00');
  await page.getByLabel('Plätze im Bus').fill('45');
  await page.getByRole('button', { name: 'Termin anlegen' }).click();
  await expect(page.getByRole('status')).toContainText('Termin angelegt');
  expect((await echt.zeilen('select title, time, hin, rueck, seats, bus from public.events'))[0])
    .toEqual({ title: 'Zunftabend <Test>', time: '19:30:00', hin: '10:15|11:00', rueck: '17:30|23:00', seats: 45, bus: true });

  await page.getByRole('button', { name: /Zunftabend <Test>/ }).click();
  await page.getByRole('button', { name: 'Plätze ändern' }).click();
  await page.getByLabel('Plätze im Bus').fill('60');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.locator('.tiles')).toContainText('0/60');

  await page.getByRole('button', { name: 'Termin bearbeiten' }).click();
  await page.getByRole('button', { name: 'Löschen', exact: true }).click();
  await dialog(page).getByRole('button', { name: 'Ja, löschen' }).click();
  await expect(page.getByRole('status')).toContainText('Termin gelöscht');
  expect(await echt.wert('select count(*)::int from public.events')).toBe(0);
});

test('Busplan, Teilnehmer und Abmeldungen', async ({ page, echt }) => {
  const heidi = await admin(echt), anna = await echt.konto('Anna Muster'), ben = await echt.konto('Ben Beispiel');
  const eid = Number(await echt.termin({ title: 'Nachtumzug' }));
  const annasApp = await echt.verbindung(anna), bensApp = await echt.verbindung(ben);
  await annasApp.rpc('book', { eid, mode: 'bus', p_hin: 2, p_rueck: 1, p_kids: 2 });
  await bensApp.rpc('book', { eid, mode: 'bus', p_hin: 0 });
  await bensApp.rpc('book', { eid, mode: 'nicht', p_why: 'krank' });

  await anmelden(page, heidi);
  await karte(page, 'Nachtumzug').getByRole('button', { name: '1 Zusage · Details' }).click();
  await expect(page.locator('.tiles')).toContainText('3/50');
  await expect(page.getByRole('row', { name: /Sonne, Kirchzarten/ })).toContainText(/3$/);
  await page.getByRole('button', { name: 'Teilnehmer' }).click();
  await expect(page.getByRole('row', { name: /Anna Muster/ })).toContainText('+2 Kinder');
  await page.getByRole('button', { name: /Absagen \(1\)/ }).click();
  await expect(page.getByRole('row', { name: /Ben Beispiel/ })).toContainText('krank');
  await expect(page.getByRole('row', { name: /Ben Beispiel/ })).toContainText('war angemeldet');

  await page.getByRole('button', { name: 'Zurück zur Verwaltung' }).click();
  await page.getByRole('button', { name: 'Abmeldungen' }).click();
  await expect(page.getByRole('heading', { name: 'Abmeldungen (1)' })).toBeVisible();
});

test('Manager sehen die Abmeldeliste und ändern Anmeldungen', async ({ page, echt }) => {
  await admin(echt);
  const anna = await echt.konto('Anna Muster'), eid = await echt.termin({ title: 'Managerumzug', seats: 10 });
  await (await echt.verbindung(anna)).rpc('book', { eid: Number(eid), mode: 'bus', p_hin: 0, p_rueck: 3 });
  await anmelden(page, await echt.konto('Vera Verantwortlich', { role: 'verantwortlich' }));
  await reiter(page, 'Verwaltung').click();
  await expect(page.getByRole('button', { name: 'Neuer Termin' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Abmeldungen' })).toBeVisible();
  await page.getByRole('button', { name: /Managerumzug/ }).click();
  await page.getByRole('button', { name: 'Teilnehmer' }).click();
  await expect(page.getByRole('button', { name: 'Anna Muster ändern' })).toBeVisible();
});

test('Mitgliederliste im Reiter Import/Export einfügen und als CSV hochladen', async ({ page, echt }) => {
  await anmelden(page, await admin(echt));
  await reiter(page, 'Verwaltung').click();
  await page.getByRole('button', { name: /^Mitglieder/ }).click();
  await expect(page.getByLabel(/In Excel die Spalten/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Import/Export' }).click();
  await expect(page.getByRole('heading', { name: 'Mitgliederliste für die Freischaltung' })).toBeVisible();
  await page.getByLabel(/In Excel die Spalten/).fill('Vorname\tNachname\tE-Mail\nMax\tMuster\tMax@Beispiel.test\nEva\tOhne\teva@@beispiel');
  await page.getByRole('button', { name: 'Liste ersetzen' }).click();
  await expect(dialog(page)).toContainText('1 Adressen übernommen, insgesamt 1');
  await expect(dialog(page)).toContainText('Nicht erkannt (1)');
  await dialog(page).getByRole('button', { name: 'Fertig' }).click();

  // Deutsches Excel: Semikolon und Windows-Zeichensatz
  await page.locator('#mlF').setInputFiles({ name: 'liste.csv', mimeType: 'text/csv', buffer: Buffer.from('Jörg;Müller;joerg@beispiel.test\r\n', 'latin1') });
  await expect(page.getByLabel(/In Excel die Spalten/)).toHaveValue(/Jörg;Müller/);
  await page.getByRole('button', { name: 'Hinzufügen' }).click();
  await expect(dialog(page)).toContainText('insgesamt 2');
  expect(await echt.zeilen('select email, first_name, last_name from public.member_list order by 1')).toEqual([
    { email: 'joerg@beispiel.test', first_name: 'Jörg', last_name: 'Müller' },
    { email: 'max@beispiel.test', first_name: 'Max', last_name: 'Muster' }]);

  await dialog(page).getByRole('button', { name: 'Fertig' }).click();
  await page.getByRole('button', { name: 'Liste löschen' }).click();
  await dialog(page).getByRole('button', { name: 'Ja, löschen' }).click();
  await expect(page.getByRole('status')).toContainText('Mitgliederliste gelöscht');
  expect(await echt.wert('select count(*)::int from public.member_list')).toBe(0);
});

test('zusätzliche Haltestelle anlegen und buchen', async ({ page, echt }) => {
  await anmelden(page, await admin(echt));
  await reiter(page, 'Verwaltung').click();
  await page.getByRole('button', { name: 'Neuer Termin' }).click();
  await page.getByLabel('Veranstaltung').fill('Umzug Stegen');
  await page.getByLabel('Datum').fill(inTagen(40));
  await page.getByLabel('Bus Hinfahrt').fill('10:00');
  await page.getByLabel('Bus Rückfahrt').fill('18:00');
  await page.getByRole('button', { name: '+ Haltestelle hinzufügen' }).click();
  await page.getByLabel('Name der Haltestelle').fill('Parkplatz Stegen');
  await page.getByLabel('Minuten').fill('20');
  await page.getByRole('button', { name: 'Termin anlegen' }).click();
  await expect(page.getByRole('status')).toContainText('Termin angelegt');
  expect(await echt.wert(`select stops from public.events where title = 'Umzug Stegen'`)).toEqual([{ name: 'Parkplatz Stegen', min: -20, off: false }]);

  await reiter(page, 'Termine').click();
  await karte(page, 'Umzug Stegen').getByRole('button', { name: 'Anmelden' }).click();
  await expect(dialog(page)).toContainText('09.40');
  await dialog(page).getByText('Parkplatz Stegen').first().click();
  await dialog(page).getByLabel(/Rückfahrt: Ausstieg/).selectOption({ label: '5 · Parkplatz Stegen' });
  await dialog(page).getByRole('button', { name: /verbindlich buchen/ }).click();
  await expect(page.locator('#app')).toContainText('Parkplatz Stegen');

  await page.getByRole('button', { name: 'Zurück zu den Terminen' }).click();
  await reiter(page, 'Verwaltung').click();
  await page.getByRole('button', { name: /Umzug Stegen/ }).click();
  await expect(page.locator('#app')).toContainText('4 · Parkplatz Stegen');
  await page.getByRole('button', { name: 'Termin bearbeiten' }).click();
  await expect(page.getByLabel('Ausblenden')).toBeDisabled();
});

test('Admin trägt eine Person ohne Konto ein und ändert ein Mitglied direkt in der Teilnehmerliste', async ({ page, echt }) => {
  const heidi = await admin(echt), anna = await echt.konto('Anna Muster');
  const eid = await echt.termin({ title: 'Gästeumzug', seats: 10 });
  await (await echt.verbindung(anna)).rpc('book', { eid: Number(eid), mode: 'bus', p_hin: 0, p_rueck: 3 });
  await anmelden(page, heidi);
  await reiter(page, 'Verwaltung').click();
  await page.getByRole('button', { name: /Gästeumzug/ }).click();
  await page.getByRole('button', { name: '+ Mitglied hinzufügen oder ändern' }).click();
  await dialog(page).getByRole('button', { name: 'Person ohne App-Konto eintragen' }).click();
  await dialog(page).getByLabel('Name (ohne App-Konto)').fill('Opa Otto');
  await dialog(page).getByRole('button', { name: 'Ein Kind mehr' }).click();
  await dialog(page).getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('status')).toContainText('Opa Otto: gespeichert');
  expect(await echt.zeilen('select name, status, kids from public.guests')).toEqual([{ name: 'Opa Otto', status: 'an', kids: 1 }]);
  await expect(page.locator('.tiles')).toContainText('3/10');
  await expect(page.locator('.tiles')).not.toContainText('offen');

  await page.getByRole('button', { name: 'Teilnehmer' }).click();
  await expect(page.locator('#app')).toContainText('Opa Otto');
  await page.getByRole('button', { name: 'Anna Muster ändern' }).click();
  await dialog(page).getByRole('button', { name: 'Fährt privat' }).click();
  await dialog(page).getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('status')).toContainText('Anna Muster: gespeichert');
  expect(await echt.anmeldung(eid, anna.id)).toMatchObject({ status: 'an', hin: null });
});

test('helles Datumsfeld nur bei eigenen Veranstaltungen im Ort, Pflicht allein reicht nicht', async ({ page, echt }) => {
  const anna = await echt.konto('Anna Muster');
  await echt.termin({ title: 'Heimumzug', place: 'Oberried, Dorfplatz', pflicht: false });
  await echt.termin({ title: 'Auswärtsumzug', place: 'Kirchzarten', pflicht: true });
  await anmelden(page, anna);
  await expect(karte(page, 'Heimumzug').locator('.date')).toHaveClass(/\bown\b/);
  await expect(karte(page, 'Auswärtsumzug').locator('.date')).not.toHaveClass(/\bown\b/);
});

test('Filter „Für Hästräger“ und „Für Guggis“ stehen allen zur Verfügung', async ({ page, echt }) => {
  const anna = await echt.konto('Anna Muster');
  await echt.termin({ title: 'Hästreffen', place: 'Kirchzarten', haes: true, guggi: false });
  await echt.termin({ title: 'Guggitreffen', place: 'Stegen', haes: false, guggi: true });
  await echt.termin({ title: 'Dorffest', place: 'Oberried, Dorfplatz', haes: false, guggi: false });
  await anmelden(page, anna);
  await page.getByRole('button', { name: 'Für Guggis' }).click();
  await expect(karte(page, 'Guggitreffen')).toBeVisible();
  await expect(karte(page, 'Dorffest')).toBeVisible();
  await expect(karte(page, 'Hästreffen')).toHaveCount(0);
  await page.getByRole('button', { name: 'Für Hästräger' }).click();
  await expect(karte(page, 'Hästreffen')).toBeVisible();
  await expect(karte(page, 'Guggitreffen')).toHaveCount(0);
});

test('Suche in der Teilnehmerliste eines Termins', async ({ page, echt }) => {
  const heidi = await admin(echt), anna = await echt.konto('Anna Muster'), ben = await echt.konto('Ben Beispiel');
  const eid = await echt.termin({ title: 'Suchumzug', seats: 10 });
  for (const k of [anna, ben]) await (await echt.verbindung(k)).rpc('book', { eid: Number(eid), mode: 'bus', p_hin: 0, p_rueck: 3 });
  await anmelden(page, heidi);
  await reiter(page, 'Verwaltung').click();
  await page.getByRole('button', { name: /Suchumzug/ }).click();
  await page.getByRole('button', { name: 'Teilnehmer' }).click();
  await page.getByLabel('Suchen').pressSequentially('ben');
  await expect(page.locator('#app')).toContainText('Ben Beispiel');
  await expect(page.locator('#app')).not.toContainText('Anna Muster');
  await expect(page.locator('#app')).toContainText('1 von 2 Personen');
});

test('Termin verborgen anlegen und später für Mitglieder freigeben', async ({ page, echt }) => {
  const heidi = await admin(echt), anna = await echt.konto('Anna Muster');
  await echt.termin({ title: 'Offenumzug' });
  await echt.termin({ title: 'Geheimumzug', visible: false });
  await anmelden(page, anna);
  await expect(karte(page, 'Offenumzug')).toBeVisible();
  await expect(karte(page, 'Geheimumzug')).toHaveCount(0);
  await reiter(page, 'Profil').click();
  await abmelden(page);
  await anmelden(page, heidi);
  await expect(karte(page, 'Offenumzug')).toBeVisible();
  await expect(karte(page, 'Geheimumzug')).toHaveCount(0);  // auch Admins sehen ihn in der Terminliste nicht
  await reiter(page, 'Verwaltung').click();
  await expect(page.getByRole('button', { name: /Geheimumzug.*Verborgen/ })).toBeVisible();
  await page.getByRole('button', { name: /Geheimumzug/ }).click();
  await page.getByRole('button', { name: 'Für Mitglieder freigeben' }).click();
  await expect(page.getByRole('status')).toContainText('Freigegeben');
  expect(await echt.wert(`select visible from public.events where title = 'Geheimumzug'`)).toBe(true);
  await reiter(page, 'Termine').click();
  await expect(karte(page, 'Geheimumzug')).toBeVisible();
});

test('Vorstand sieht die Verwaltung nur lesend, Admin schaltet Rechte frei und vergibt Rollen', async ({ page, echt }) => {
  const heidi = await admin(echt), vera = await echt.konto('Vera Vorstand', { role: 'vorstand' }), anna = await echt.konto('Anna Muster');
  const eid = await echt.termin({ title: 'Vorstandsumzug', seats: 10 });
  await (await echt.verbindung(anna)).rpc('book', { eid: Number(eid), mode: 'bus', p_hin: 0, p_rueck: 3 });
  await anmelden(page, vera);
  await reiter(page, 'Verwaltung').click();
  await expect(page.getByRole('button', { name: 'Neuer Termin' })).toHaveCount(0);
  await page.getByRole('button', { name: /Vorstandsumzug/ }).click();
  await page.getByRole('button', { name: 'Teilnehmer' }).click();
  await expect(page.locator('#app')).toContainText('Anna Muster');
  await expect(page.getByRole('button', { name: 'Anna Muster ändern' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Termin bearbeiten' })).toHaveCount(0);
  await reiter(page, 'Profil').click();
  await abmelden(page);

  await anmelden(page, heidi);
  await reiter(page, 'Verwaltung').click();
  await page.getByRole('button', { name: 'Mitglieder' }).click();
  await page.getByLabel('Anmeldungen ändern, Plätze zuteilen').check();
  await expect(page.getByRole('status')).toContainText('Rechte des Vorstands gespeichert');
  await expect(page.getByLabel('Rolle von Anna Muster').locator('option')).toHaveText(['Mitglied', 'Vorstand (nur ansehen)', 'Manager (Termine und Anmeldungen bearbeiten)', 'Admin (alle Rechte)']);
  await page.getByLabel('Rolle von Anna Muster').selectOption('admin');
  await expect(page.getByRole('status')).toContainText('Rolle gespeichert');
  expect(await echt.wert(`select role || '/' || approver from public.profiles where name = 'Anna Muster'`)).toBe('verantwortlich/true');
  await reiter(page, 'Profil').click();
  await abmelden(page);

  await anmelden(page, vera);
  await reiter(page, 'Verwaltung').click();
  await page.getByRole('button', { name: /Vorstandsumzug/ }).click();
  await page.getByRole('button', { name: 'Teilnehmer' }).click();
  await expect(page.getByRole('button', { name: 'Anna Muster ändern' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Termin bearbeiten' })).toHaveCount(0);
});

test('Anmeldungen importieren mit Vorschau und wieder exportieren', async ({ page, echt }) => {
  const heidi = await admin(echt), anna = await echt.konto('Anna Muster');
  await echt.termin({ title: 'Importumzug', date: '2027-01-08', seats: 10, kids: true });
  await anmelden(page, heidi);
  await reiter(page, 'Verwaltung').click();
  await page.getByRole('button', { name: 'Import/Export' }).click();
  const csv = (txt) => ({ name: 'liste.csv', mimeType: 'text/csv', buffer: Buffer.from('\uFEFF' + txt) });
  await page.locator('#liF').setInputFiles(csv('Datum;Termin;Name;E-Mail;Anmeldung;Kinder;Einstieg;Ausstieg;Fahrt\n08.01.2027;Importumzug;Anna Muster;' + anna.email + ';Bus;1;1;4;\n08.01.2027;;Otto Opa;otto@beispiel.test;Warteliste;0;Sonne, Kirchzarten;;\n09.01.2027;Gibtsnicht;X Y;;Bus;0;1;;\n'));
  await expect(page.locator('#app')).toContainText('Zeile 4: Kein Termin am 09.01.2027');
  await expect(page.getByRole('button', { name: 'Jetzt importieren' })).toHaveCount(0);
  await page.locator('#liF').setInputFiles(csv('Datum;Termin;Name;E-Mail;Anmeldung;Kinder;Einstieg;Ausstieg;Fahrt\n08.01.2027;Importumzug;Anna Muster;' + anna.email + ';Bus;1;1;4;\n08.01.2027;;Otto Opa;otto@beispiel.test;Warteliste;0;Sonne, Kirchzarten;;\n'));
  await expect(page.locator('#app')).toContainText('2 Anmeldungen');
  await expect(page.locator('#app')).toContainText('Nicht registriert (1): Otto Opa');
  await page.getByRole('button', { name: 'Jetzt importieren' }).click();
  await expect(page.getByRole('status')).toContainText('Importiert: 1 mit Konto, 1 nicht registriert');
  expect(await echt.wert(`select kids from public.signups s join public.profiles p on p.id = s.user_id where p.name = 'Anna Muster'`)).toBe(1);
  expect(await echt.wert(`select status from public.guests where name = 'Otto Opa'`)).toBe('warte');

  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'CSV-Datei herunterladen' }).click()]);
  const text = (await (await import('node:fs/promises')).readFile(await dl.path(), 'utf8')).replace(/^\uFEFF/, '');
  expect(text.split('\r\n')).toEqual([
    'Datum;Termin;Name;E-Mail;Anmeldung;Kinder;Einstieg;Ausstieg;Fahrt',
    '08.01.2027;Importumzug;Anna Muster;' + anna.email + ';Bus;1;Grundschule, Oberried;Grundschule, Oberried;',
    '08.01.2027;Importumzug;Otto Opa;otto@beispiel.test;Warteliste;0;Sonne, Kirchzarten;;',
  ]);
});

test('Export: Werte, die Excel als Formel lesen würde, werden als Text geschrieben und beim Import zurückgelesen', async ({ page, echt }) => {
  const heidi = await admin(echt);
  await echt.termin({ title: 'Formelumzug', date: '2027-01-08', seats: 10 });
  await anmelden(page, heidi);
  await reiter(page, 'Verwaltung').click();
  await page.getByRole('button', { name: 'Import/Export' }).click();
  const csv = (txt) => ({ name: 'liste.csv', mimeType: 'text/csv', buffer: Buffer.from(txt) });
  await page.locator('#liF').setInputFiles(csv('Datum;Termin;Name;E-Mail;Anmeldung;Kinder;Einstieg;Ausstieg;Fahrt\n08.01.2027;Formelumzug;=1+1 Test;;Bus;0;1;;\n'));
  await page.getByRole('button', { name: 'Jetzt importieren' }).click();
  await expect(page.getByRole('status')).toContainText('Importiert');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'CSV-Datei herunterladen' }).click()]);
  const text = (await (await import('node:fs/promises')).readFile(await dl.path(), 'utf8')).replace(/^\uFEFF/, '');
  expect(text).toContain(";'=1+1 Test;");
  await page.locator('#liF').setInputFiles(csv(text));
  await page.getByRole('button', { name: 'Jetzt importieren' }).click();
  await expect(page.getByRole('status')).toContainText('Importiert');
  expect(await echt.zeilen(`select name from public.guests`)).toEqual([{ name: '=1+1 Test' }]);
});

test('Einstiegsliste: Vorstand hakt ab, Haken anderer Helfer erscheinen von selbst', async ({ page, echt }) => {
  await admin(echt);
  const vera = await echt.konto('Vera Vorstand', { role: 'vorstand' }), anna = await echt.konto('Anna Muster'), ben = await echt.konto('Ben Beispiel');
  const eid = await echt.termin({ title: 'Einstiegsumzug', seats: 10 });
  await (await echt.verbindung(anna)).rpc('book', { eid: Number(eid), mode: 'bus', p_hin: 0, p_rueck: 3, p_kids: 1 });
  await (await echt.verbindung(ben)).rpc('book', { eid: Number(eid), mode: 'bus', p_hin: 1, p_rueck: 3 });
  await anmelden(page, vera);
  await reiter(page, 'Verwaltung').click();
  await page.getByRole('button', { name: /Einstiegsumzug/ }).click();
  await page.getByRole('button', { name: 'Einstieg' }).click();
  await expect(page.locator('.cksum')).toContainText('0 von 3 Personen im Bus');
  await page.getByRole('button', { name: /Anna Muster/ }).click();
  await expect(page.getByRole('button', { name: /Anna Muster/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.cksum')).toContainText('2 von 3 Personen im Bus · 1 fehlen');
  await expect.poll(() => echt.wert(`select count(*)::int from public.checkins where dir = 'hin'`)).toBe(1);

  await page.getByLabel('Nur Fehlende zeigen').check();
  await expect(page.getByRole('button', { name: /Anna Muster/ })).toHaveCount(0);
  // Ein anderer Helfer hakt Ben ab
  await (await echt.verbindung(vera)).rpc('set_checkin', { eid: Number(eid), p_dir: 'hin', p_on: true, uid: ben.id });
  await expect(page.locator('.cksum')).toContainText('3 von 3 Personen im Bus · alle da', { timeout: 15000 });

  await page.getByRole('button', { name: 'Rückfahrt' }).click();
  await expect(page.locator('.cksum')).toContainText('0 von 3 Personen im Bus');
});
