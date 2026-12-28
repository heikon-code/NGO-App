import { anmelden, dialog, expect, karte, reiter, test } from '../hilfe/app.mjs';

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
  await dialog(page).getByRole('button', { name: 'Ein Kind weniger' }).click();
  await dialog(page).getByRole('button', { name: '1 Platz verbindlich buchen' }).click();
  await expect(page.getByRole('heading', { name: 'Änderung gespeichert' })).toBeVisible();
  await page.getByRole('button', { name: 'Zurück zu den Terminen' }).click();

  await reiter(page, 'Meine Fahrten').click();
  await k.getByRole('button', { name: 'Ändern' }).click();
  await dialog(page).getByRole('button', { name: 'Komme nicht' }).click();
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
  await dialog(page).getByRole('button', { name: 'Ja, abmelden' }).click();
  await expect(page.getByRole('heading', { name: 'Abmeldung erfolgreich' })).toBeVisible();
  expect(await echt.anmeldung(eid, anna.id)).toBeUndefined();
});

test('voller Bus: Warteliste, Angebot annehmen', async ({ page, echt }) => {
  const anna = await echt.konto('Anna Muster'), ben = await echt.konto('Ben Beispiel');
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
  await page.reload();
  await page.getByRole('button', { name: 'Ein Busplatz ist für dich frei!' }).click();
  await page.getByRole('button', { name: 'Platz annehmen' }).click();
  await expect(page.getByRole('heading', { name: 'Du bist dabei!' })).toBeVisible();
  expect((await echt.anmeldung(eid, anna.id)).status).toBe('an');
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
