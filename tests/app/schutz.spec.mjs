import { abmelden, anmelden, expect, inTagen, karte, reiter, test } from '../hilfe/app.mjs';
import { lies } from '../hilfe/db.mjs';

test('die Seite lädt nur eigene Dateien und die eigene Datenbank', async () => {
  const regeln = lies('index.html').match(/Content-Security-Policy" content="([^"]+)"/)[1];
  expect(regeln).toContain("default-src 'none'");
  expect(regeln).toContain("script-src 'self';");
  expect(regeln).toContain(lies('js/config.js').match(/supabaseUrl: '([^']+)'/)[1]);
});

test('Text in Terminen wird als Text angezeigt', async ({ page, echt }) => {
  const admin = await echt.konto('Admin', { role: 'verantwortlich', approver: true });
  // Ohne die Prüfung in der Datenbank, damit die App selbst geprüft wird
  await echt.c.query('alter table public.events drop constraint events_zeiten_check');
  try {
    const x = '<i class="fremd">x</i>';
    await echt.termin({ title: 'Umzug ' + x, place: x, note: x, hin: x, rueck: x, date: inTagen(5) });
    await anmelden(page, admin);
    await expect(karte(page, 'Umzug')).toBeVisible();
    await expect(page.locator('.fremd')).toHaveCount(0);
    await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
    await expect(page.locator('.fremd')).toHaveCount(0);
  } finally {
    await echt.c.query('delete from public.events');
    await echt.c.query(`alter table public.events add constraint events_zeiten_check check (hin !~ '[<>&"'']' and rueck !~ '[<>&"'']')`);
  }
});

test('Manager vergeben Mitglied und Vorstand, Manager und Admins verwaltet nur der Admin', async ({ page, echt }) => {
  const admin = await echt.konto('Heidi Admin', { role: 'verantwortlich', approver: true }), chef = await echt.konto('Carl Chef', { role: 'verantwortlich' });
  await echt.konto('Anna Muster');
  for (const [wer, opts, n] of [[chef, ['Mitglied', 'Vorstand (nur ansehen)'], 1], [admin, 4, 2]]) {
    await anmelden(page, wer);
    await reiter(page, 'Verwaltung').click();
    await page.getByRole('button', { name: 'Mitglieder', exact: true }).click();
    await expect(page.getByLabel('Gruppe von Anna Muster')).toBeVisible();
    if (Array.isArray(opts)) await expect(page.getByLabel('Rolle von Anna Muster').locator('option')).toHaveText(opts);
    else await expect(page.getByLabel('Rolle von Anna Muster').locator('option')).toHaveCount(opts);
    await expect(page.getByLabel('Rolle von Heidi Admin')).toHaveCount(0);
    await expect(page.getByLabel('Rolle von Carl Chef')).toHaveCount(wer === admin ? 1 : 0);
    await expect(page.getByRole('button', { name: 'Entfernen' })).toHaveCount(n);
    await reiter(page, 'Profil').click();
    await abmelden(page);
  }
});
