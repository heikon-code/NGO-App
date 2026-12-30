import { abmelden, anmelden, dialog, expect, karte, reiter, test } from '../hilfe/app.mjs';

test('anmelden, Bus buchen, ändern und wieder absagen', async ({ page, echt }) => {
  const anna = await echt.konto('Anna Muster');
  const eid = await echt.termin({ title: 'Nachtumzug', seats: 10 });
  await anmelden(page, anna);

  const k = karte(page, 'Nachtumzug');
  await expect(k).toContainText('10 Plätze frei');
  await k.getByRole('button', { name: 'Anmelden' }).click();
  await dialog(page).getByText('Weilersbacher Weg, Oberried').first().click();
  await dialog(page).getByRole('button', { name: 'Ein Kind mehr' }).click();
  await dialog(page).getByRole('button', { name: '2 Plätze verbindlich buchen' }).click();
  await expect(page.getByRole('heading', { name: 'Du bist dabei!' })).toBeVisible();
  await expect(page.locator('#app')).toContainText('10.50 Uhr');
  expect(await echt.anmeldung(eid, anna.id)).toMatchObject({ status: 'an', hin: 1, rueck: 3, kids: 1 });

  await page.getByRole('button', { name: 'Zurück zu den Terminen' }).click();
  await expect(k).toContainText('Angemeldet mit Bus');
  await expect(k).toContainText('8 frei');
  await k.getByRole('button', { name: 'Ändern' }).click();
  await expect(dialog(page).locator('.curbook')).toContainText('Mit Bus, 2 Plätze fest gebucht (du und 1 Kind)');
  await expect(dialog(page).locator('.curbook')).toContainText('Einstieg: 2 · Weilersbacher Weg, Oberried');
  await expect(dialog(page).getByRole('button', { name: 'Nichts geändert' })).toBeDisabled();
  await dialog(page).getByRole('button', { name: 'Ein Kind weniger' }).click();
  await expect(dialog(page)).toContainText('Danach 1 Platz statt 2 gebucht');
  await dialog(page).getByRole('button', { name: 'Änderung speichern' }).click();
  await expect(page.getByRole('heading', { name: 'Änderung gespeichert' })).toBeVisible();
  await page.getByRole('button', { name: 'Zurück zu den Terminen' }).click();

  await reiter(page, 'Meine Fahrten').click();
  await k.getByRole('button', { name: 'Ändern' }).click();
  await expect(dialog(page).locator('.curbook')).toContainText('Mit Bus, 1 Platz fest gebucht');
  await dialog(page).getByRole('button', { name: 'Absagen' }).click();
  await dialog(page).getByLabel('Grund').fill('krank');
  await dialog(page).getByRole('button', { name: 'Absage speichern' }).click();
  await expect(page.getByRole('heading', { name: 'Absage gespeichert' })).toBeVisible();
  await page.getByRole('button', { name: 'Zurück zu den Terminen' }).click();
  await expect(k).toContainText('Abgemeldet');
  await expect(k).toContainText('10 frei');
  expect(await echt.anmeldung(eid, anna.id)).toMatchObject({ status: 'ab', why: 'krank' });

  // Nach dem Neuladen bleibt man angemeldet
  await page.reload();
  await expect(k).toContainText('Abgemeldet');
});

test('über den Knopf "Wieder abmelden" wird der Platz frei', async ({ page, echt }) => {
  const anna = await echt.konto('Anna Muster'), eid = await echt.termin({ title: 'Nachtumzug' });
  await anmelden(page, anna);
  await karte(page, 'Nachtumzug').getByRole('button', { name: 'Anmelden' }).click();
  await dialog(page).getByRole('button', { name: 'verbindlich buchen' }).click();
  await page.getByRole('button', { name: 'Wieder abmelden' }).click();
  await dialog(page).getByLabel('Grund (freiwillig)').fill('krank');
  await dialog(page).getByRole('button', { name: 'Ja, abmelden' }).click();
  await expect(page.getByRole('heading', { name: 'Abmeldung erfolgreich' })).toBeVisible();
  expect(await echt.anmeldung(eid, anna.id)).toMatchObject({ status: 'ab', why: 'krank', hin: null });
});

test('voller Bus: Warteliste, Admin teilt den frei gewordenen Platz zu', async ({ page, echt }) => {
  const anna = await echt.konto('Anna Muster'), ben = await echt.konto('Ben Beispiel');
  const admin = await echt.konto('Heidi Admin', { role: 'verantwortlich', approver: true });
  const eid = await echt.termin({ title: 'Nachtumzug', seats: 1, kids: false });
  const bensApp = await echt.verbindung(ben);
  expect((await bensApp.rpc('book', { eid: Number(eid), mode: 'bus', p_hin: 0 })).data).toBe('bus');

  await anmelden(page, anna);
  const k = karte(page, 'Nachtumzug');
  await expect(k).toContainText('BUS VOLL');
  await k.getByRole('button', { name: 'Warteliste' }).click();
  await dialog(page).getByRole('button', { name: 'Auf die Warteliste' }).click();
  await expect(page.locator('#app')).toContainText('Du bist auf Platz 1');

  await bensApp.rpc('withdraw', { eid: Number(eid) });
  expect((await echt.anmeldung(eid, anna.id)).status, 'kein automatisches Nachrücken').toBe('warte');
  await page.getByRole('button', { name: 'Zurück zu den Terminen' }).click();
  await reiter(page, 'Profil').click();
  await abmelden(page);
  await anmelden(page, admin);
  await reiter(page, 'Verwaltung').click();
  await page.getByRole('button', { name: /Nachtumzug/ }).click();
  await page.getByRole('button', { name: /^Warteliste/ }).click();
  await expect(page.locator('#app')).toContainText('1. Anna Muster seit');
  await page.getByRole('button', { name: 'Zuteilen' }).click();
  await dialog(page).getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('status')).toContainText('Anna Muster: Platz zugeteilt, E-Mail ist unterwegs');
  expect(await echt.anmeldung(eid, anna.id)).toMatchObject({ status: 'an', hin: 0 });
});

test('ist der letzte Platz inzwischen weg, landet man auf der Warteliste', async ({ page, echt }) => {
  const anna = await echt.konto('Anna Muster'), ben = await echt.konto('Ben Beispiel');
  const eid = await echt.termin({ title: 'Nachtumzug', seats: 1 });
  await anmelden(page, anna);
  await karte(page, 'Nachtumzug').getByRole('button', { name: 'Anmelden' }).click();
  await (await echt.verbindung(ben)).rpc('book', { eid: Number(eid), mode: 'bus', p_hin: 0 });
  await dialog(page).getByRole('button', { name: 'verbindlich buchen' }).click();
  await expect(page.getByRole('heading', { name: 'Du stehst auf der Warteliste' })).toBeVisible();
});

test('Termin ohne Bus: einfach zusagen', async ({ page, echt }) => {
  const anna = await echt.konto('Anna Muster'), eid = await echt.termin({ title: 'Kinderball', bus: false, hin: '', rueck: '', seats: 0 });
  await anmelden(page, anna);
  await karte(page, 'Kinderball').getByRole('button', { name: 'Anmelden' }).click();
  await expect(dialog(page).getByRole('button', { name: 'Mit Bus' })).toHaveCount(0);
  await dialog(page).getByRole('button', { name: 'Zusage speichern' }).click();
  await expect(page.getByRole('heading', { name: 'Du bist dabei!' })).toBeVisible();
  expect((await echt.anmeldung(eid, anna.id)).status).toBe('an');
});

test('weiteres Kind auf die Warteliste, Meine Fahrten zeigt es getrennt', async ({ page, echt }) => {
  const anna = await echt.konto('Anna Muster'), ben = await echt.konto('Ben Bus'), cara = await echt.konto('Cara C');
  const eid = await echt.termin({ title: 'Kinderumzug', seats: 3 });
  const voll = await echt.termin({ title: 'Vollumzug', seats: 1 });
  const db = await echt.verbindung(ben);
  await db.rpc('book', { eid, mode: 'bus', p_hin: 0, p_rueck: 3 });
  await (await echt.verbindung(cara)).rpc('book', { eid: voll, mode: 'bus', p_hin: 0, p_rueck: 3 });
  await anmelden(page, anna);

  const k = karte(page, 'Kinderumzug');
  await k.getByRole('button', { name: 'Anmelden' }).click();
  await dialog(page).getByRole('button', { name: 'Ein Kind mehr' }).click();
  await dialog(page).getByRole('button', { name: '2 Plätze verbindlich buchen' }).click();
  await page.getByRole('button', { name: 'Zurück zu den Terminen' }).click();
  await k.getByRole('button', { name: 'Ändern' }).click();
  await dialog(page).getByRole('button', { name: 'Ein Kind mehr' }).click();
  await dialog(page).getByRole('button', { name: 'Buchung behalten, Kind auf die Warteliste' }).click();
  await expect(page.getByRole('heading', { name: 'Buchung bleibt, Kind wartet' })).toBeVisible();
  expect(await echt.anmeldung(eid, anna.id)).toMatchObject({ status: 'an', kids: 1, extra: 1 });
  await page.getByRole('button', { name: 'Zurück zu den Terminen' }).click();

  await karte(page, 'Vollumzug').getByRole('button', { name: 'Warteliste' }).click();
  await dialog(page).getByRole('button', { name: 'Auf die Warteliste' }).click();
  await page.getByRole('button', { name: 'Zurück zu den Terminen' }).click();

  await reiter(page, 'Meine Fahrten').click();
  await expect(karte(page, 'Kinderumzug')).toContainText('Bestätigt: 2 Plätze');
  await expect(karte(page, 'Kinderumzug')).toContainText('Warteliste: 1 Kind');
  await expect(karte(page, 'Kinderumzug')).not.toHaveClass(/dim/);
  await expect(karte(page, 'Vollumzug')).toHaveClass(/dim/);
});

test('Meine Fahrten: Absagen stehen getrennt unten', async ({ page, echt }) => {
  const anna = await echt.konto('Anna Muster');
  const a = await echt.termin({ title: 'Zugesagt-Umzug', seats: 10 }), b = await echt.termin({ title: 'Abgesagt-Umzug', seats: 10 });
  const v = await echt.verbindung(anna);
  await v.rpc('book', { eid: Number(a), mode: 'bus', p_hin: 0, p_rueck: 3 });
  await v.rpc('book', { eid: Number(b), mode: 'nicht' });
  await anmelden(page, anna);
  await reiter(page, 'Meine Fahrten').click();
  await expect(page.locator('hr.sep')).toHaveCount(1);
  const text = await page.locator('#app').innerText();
  expect(text.indexOf('Zugesagt-Umzug')).toBeLessThan(text.indexOf('Abgesagt\n'));
  expect(text.indexOf('Abgesagt\n')).toBeLessThan(text.indexOf('Abgesagt-Umzug'));
});
