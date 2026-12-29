import { PASSWORT, abmelden, anmelden, dialog, expect, karte, linkAusMail, postfachLeeren, reiter, test } from '../hilfe/app.mjs';

test.beforeEach(postfachLeeren);

test('Registrierung über den E-Mail-Link, Freischaltung durch den Admin', async ({ page, echt }) => {
  const admin = await echt.konto('Heidi Admin', { role: 'verantwortlich', approver: true });
  await echt.termin({ title: 'Nachtumzug' });

  await page.goto('/');
  await page.getByRole('button', { name: 'Jetzt registrieren' }).click();
  await page.getByLabel('E-Mail-Adresse').fill('neu@beispiel.test');
  await page.getByRole('button', { name: 'Bestätigungs-Link schicken' }).click();
  await expect(page.getByRole('heading', { name: 'Schau in dein Postfach' })).toBeVisible();

  await page.goto(await linkAusMail('neu@beispiel.test'));
  await page.getByLabel('Vor- und Nachname').fill('Nina Neu');
  await page.getByLabel('Ich bin dabei als').selectOption({ label: 'Guggi' });
  await page.getByLabel('Eigene Kinder unter 16').selectOption('2');
  await page.getByLabel('Passwort wählen').fill(PASSWORT);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Registrierung absenden' }).click();
  await expect(page.getByRole('heading', { name: 'Danke für deine Registrierung!' })).toBeVisible();

  // Der Admin schaltet über die App frei
  await abmelden(page);
  await anmelden(page, admin);
  await reiter(page, 'Verwaltung').click();
  await page.getByRole('button', { name: /^Mitglieder/ }).click();
  await expect(page.getByRole('heading', { name: 'Neue Registrierungen (1)' })).toBeVisible();
  await page.getByRole('button', { name: 'Freischalten' }).click();
  await expect(page.getByRole('status')).toContainText('Nina Neu ist freigeschaltet');
  await reiter(page, 'Profil').click();
  await abmelden(page);

  expect(await echt.wert(`select kids_u16 from public.profiles where email = 'neu@beispiel.test'`)).toBe(2);
  await anmelden(page, { email: 'neu@beispiel.test' });
  await expect(karte(page, 'Nachtumzug')).toBeVisible();
  await expect(reiter(page, 'Verwaltung')).toHaveCount(0);
});

test('falsches Passwort und nicht freigeschaltetes Konto', async ({ page, echt }) => {
  await echt.konto('Heidi Admin', { role: 'verantwortlich', approver: true });
  const offen = await echt.konto('Olaf Offen', { status: 'offen' });
  await anmelden(page, offen, 'falsches-passwort');
  await expect(page.getByRole('alert')).toHaveText('E-Mail-Adresse oder Passwort stimmt nicht.');
  await anmelden(page, offen);
  await expect(page.getByRole('heading', { name: 'Noch nicht freigeschaltet' })).toBeVisible();
});

test('Passwort vergessen', async ({ page, echt }) => {
  const anna = await echt.konto('Anna Muster');
  await page.goto('/');
  await page.getByLabel('E-Mail-Adresse').fill(anna.email);
  await page.getByRole('button', { name: 'Passwort vergessen?' }).click();
  await expect(page.getByRole('heading', { name: 'Schau in dein Postfach' })).toBeVisible();
  await page.goto(await linkAusMail(anna.email));
  await page.getByLabel('Neues Passwort').fill('Ganz-Neues-Passwort-1');
  await page.getByRole('button', { name: 'Passwort speichern' }).click();
  await reiter(page, 'Profil').click();
  await abmelden(page);
  await anmelden(page, anna, 'Ganz-Neues-Passwort-1');
  await expect(page.getByRole('button', { name: 'Profil von Anna Muster' })).toBeVisible();
});

test('eigenes Konto löschen', async ({ page, echt }) => {
  await echt.konto('Heidi Admin', { role: 'verantwortlich', approver: true });
  const anna = await echt.konto('Anna Muster');
  await anmelden(page, anna);
  await reiter(page, 'Profil').click();
  await page.getByRole('button', { name: 'Konto löschen' }).click();
  await dialog(page).getByRole('button', { name: 'Ja, endgültig löschen' }).click();
  await expect(page.getByRole('button', { name: 'Jetzt registrieren' })).toBeVisible();
  expect(await echt.wert('select count(*)::int from auth.users where id = $1', [anna.id])).toBe(0);
});

test('bei kurzer Überlastung versucht die App die Anmeldung selbst noch einmal', async ({ page, echt }) => {
  const anna = await echt.konto('Anna Muster');
  let n = 0;
  await page.route('**/auth/v1/token**', route => {
    if (n++ < 2) return route.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ code: 'over_request_rate_limit', message: 'Request rate limit reached' }) });
    return route.continue();
  });
  await anmelden(page, anna);
  await expect(page.getByRole('status')).toContainText('Gerade ist viel los');
  await expect(page.getByRole('button', { name: 'Profil von Anna Muster' })).toBeVisible({ timeout: 15000 });
  expect(n).toBe(3);
});

test('feste E-Mail-Grenze: verständliche Meldung statt endlosem Wiederholen', async ({ page }) => {
  let n = 0;
  await page.route('**/auth/v1/otp**', route => { n++; return route.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ code: 'over_email_send_rate_limit', message: 'email rate limit exceeded' }) }); });
  await page.goto('/');
  await page.getByRole('button', { name: 'Jetzt registrieren' }).click();
  await page.getByLabel('E-Mail-Adresse').fill('neu@beispiel.test');
  await page.getByRole('button', { name: /Bestätigungs-Link/ }).click();
  await expect(page.getByRole('status')).toContainText('in etwa einer Stunde');
  expect(n).toBe(1);
});
