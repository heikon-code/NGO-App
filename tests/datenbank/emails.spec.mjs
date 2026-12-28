// Prüft, welche E-Mails die App bei Brevo in Auftrag geben würde. Die Transaktion
// wird verworfen, bevor etwas das Haus verlässt.
import { randomUUID } from 'node:crypto';
import { expect, test } from '../hilfe/db.mjs';

const einschalten = async db => {
  await db.c.query(`select vault.create_secret('test-schluessel', 'brevo_api_key')`);
  await db.c.query(`update public.settings set value = 'absender@beispiel.test' where key = 'sender_email'`);
};
const post = async db => (await db.zeilen(`select url, convert_from(body, 'utf8') b from net.http_request_queue order by id`))
  .map(z => ({ url: z.url, ...JSON.parse(z.b) })).map(m => ({ url: m.url, an: m.to[0].email, betreff: m.subject, html: m.htmlContent }));

test('ohne Schlüssel oder Absender wird nichts verschickt', async ({ db }) => {
  await db.bus(await db.mitglied('Anna'), await db.termin());
  expect(await post(db)).toEqual([]);
});

test('Buchung, Warteliste, freier Platz (an Admins) und Zuteilung lösen je eine E-Mail aus', async ({ db }) => {
  await einschalten(db);
  const admin = await db.admin(), anna = await db.mitglied('Anna'), ben = await db.mitglied('Ben'), eid = await db.termin({ seats: 1, title: 'Umzug <b>' });
  await db.bus(anna, eid);
  await db.bus(ben, eid);
  await db.rpc(anna, 'withdraw', { eid });
  await db.rpc(admin, 'admin_set_signup', { eid, uid: ben, mode: 'bus', p_hin: 0, p_rueck: 3 });
  const m = await post(db);
  expect(m.map(x => [x.an, x.betreff])).toEqual([
    ['anna@beispiel.test', 'Busplatz gebucht: Umzug <b>'],
    ['ben@beispiel.test', 'Warteliste: Umzug <b>'],
    ['admin@beispiel.test', 'Freier Busplatz: Umzug <b>'],
    ['ben@beispiel.test', 'Deine Anmeldung wurde geändert: Umzug <b>'],
  ]);
  expect(m[3].html).toContain('Du hast einen Platz im Bus');
  expect(m[0].url).toBe('https://api.brevo.com/v3/smtp/email');
  expect(m[0].html).toContain('Umzug &lt;b&gt;');
  expect(m[0].html).toContain('Einstieg: Grundschule, Oberried');
});

test('wer E-Mails abbestellt hat, bekommt keine', async ({ db }) => {
  await einschalten(db);
  await db.bus(await db.mitglied('Anna', { notify: false }), await db.termin());
  expect(await post(db)).toEqual([]);
});

test('Registrierung: Admin wird benachrichtigt, danach die Person', async ({ db }) => {
  await einschalten(db);
  const admin = await db.admin(), neu = randomUUID();
  await db.verantwortlich();
  await db.c.query('insert into auth.users (id, email) values ($1, $2)', [neu, 'neu@beispiel.test']);
  await db.rpc(neu, 'complete_registration', { p_name: 'Neu Hier', p_grp: 'haes' });
  await db.rpc(admin, 'approve_member', { uid: neu });
  expect((await post(db)).map(x => [x.an, x.betreff])).toEqual([
    ['admin@beispiel.test', 'Neue Registrierung: Neu Hier'],
    ['neu@beispiel.test', 'Dein Zugang ist freigeschaltet'],
  ]);
});
