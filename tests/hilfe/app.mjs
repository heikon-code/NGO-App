// Öffnet die App im Browser, verbunden mit der lokalen Testdatenbank.
import { test as dbTest, expect, inTagen, lies, supabase, PASSWORT } from './db.mjs';

export const test = dbTest.extend({
  page: async ({ page }, use) => {
    const s = supabase(), fremd = [], fehler = [];
    // Nichts darf den eigenen Rechner verlassen, vor allem nicht zur echten Datenbank
    await page.route('**/*', r => {
      if (new URL(r.request().url()).hostname === '127.0.0.1') return r.continue();
      fremd.push(r.request().url());
      return r.abort();
    });
    await page.route('**/js/config.js', r => r.fulfill({
      contentType: 'text/javascript',
      body: lies('js/config.js') + `\nObject.assign(window.APP_CONFIG, ${JSON.stringify({ supabaseUrl: s.API_URL, supabaseKey: s.PUBLISHABLE_KEY })});`,
    }));
    // Verstöße gegen die Schutzregeln der Seite zählen als Fehler
    page.on('console', m => { if (/Content Security Policy/.test(m.text())) fehler.push(m.text()); });
    page.on('pageerror', e => fehler.push(String(e)));
    await use(page);
    expect(fremd, 'Die App darf keine fremden Server ansprechen').toEqual([]);
    expect(fehler, 'JavaScript-Fehler in der App').toEqual([]);
  },
});
export { expect, inTagen, PASSWORT };

export async function anmelden(page, konto, passwort = PASSWORT) {
  await page.goto('/');
  await page.getByLabel('E-Mail-Adresse').fill(konto.email);
  await page.getByLabel('Passwort', { exact: true }).fill(passwort);
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
}
export async function abmelden(page) {
  await page.getByRole('button', { name: 'Abmelden', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Jetzt registrieren' })).toBeVisible();
}
export const karte = (page, titel) => page.getByRole('article').filter({ hasText: titel });
export const dialog = page => page.getByRole('dialog');
export const reiter = (page, name) => page.getByRole('navigation').getByRole('button', { name });

/** Wartet auf die neueste E-Mail an diese Adresse und gibt den Link darin zurück */
export async function linkAusMail(email, nach = 0) {
  const api = supabase().MAILPIT_URL + '/api/v1/';
  let mails = [];
  await expect.poll(async () => {
    mails = (await (await fetch(api + 'search?query=' + encodeURIComponent(`to:"${email}"`))).json()).messages;
    return mails.length;
  }, { message: 'E-Mail an ' + email }).toBeGreaterThan(nach);
  const mail = await (await fetch(api + 'message/' + mails[0].ID)).json();
  return mail.HTML.match(/href="([^"]+)"/)[1].replaceAll('&amp;', '&');
}
export const postfachLeeren = () => fetch(supabase().MAILPIT_URL + '/api/v1/messages', { method: 'DELETE' });
