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

test('nur freier Platz (an Admins) und Nachrücken lösen E-Mails aus, Buchung und Warteliste nicht', async ({ db }) => {
  await einschalten(db);
  const admin = await db.admin(), anna = await db.mitglied('Anna'), ben = await db.mitglied('Ben'), eid = await db.termin({ seats: 1, title: 'Umzug <b>' });
  await db.bus(anna, eid);
  await db.bus(ben, eid);
  expect(await post(db)).toEqual([]);
  await db.rpc(anna, 'withdraw', { eid });
  await db.rpc(admin, 'admin_set_signup', { eid, uid: ben, mode: 'bus', p_hin: 0, p_rueck: 3 });
  const m = await post(db);
  expect(m.map(x => [x.an, x.betreff])).toEqual([
    ['admin@beispiel.test', 'Freier Busplatz: Umzug <b>'],
    ['ben@beispiel.test', 'Du hast einen Busplatz: Umzug <b>'],
  ]);
  expect(m[1].url).toBe('https://api.brevo.com/v3/smtp/email');
  expect(m[1].html).toContain('Du hast einen Platz im Bus');
  expect(m[1].html).toContain('Umzug &lt;b&gt;');
  expect(m[1].html).toContain('Einstieg: Grundschule, Oberried');
});

test('Änderungen durch Admins ohne Nachrücken lösen keine E-Mail aus', async ({ db }) => {
  await einschalten(db);
  const admin = await db.admin(), anna = await db.mitglied('Anna'), eid = await db.termin();
  await db.bus(anna, eid);
  await db.rpc(admin, 'admin_set_signup', { eid, uid: anna, mode: 'bus', p_kids: 2, p_hin: 0, p_rueck: 3 });
  await db.rpc(admin, 'admin_set_signup', { eid, uid: anna, mode: 'ohne' });
  await db.rpc(admin, 'admin_set_signup', { eid, uid: anna, mode: 'warte', p_hin: 0, p_rueck: 3 });
  await db.rpc(admin, 'admin_set_signup', { eid, uid: anna, mode: 'nicht' });
  expect(await post(db)).toEqual([]);
});

test('wartendes Kind bekommt einen Platz: E-Mail ans Mitglied', async ({ db }) => {
  await einschalten(db);
  const admin = await db.admin(), anna = await db.mitglied('Anna'), ben = await db.mitglied('Ben'), eid = await db.termin({ seats: 2, title: 'Kinderumzug' });
  await db.bus(anna, eid);
  await db.bus(ben, eid);
  expect(await db.bus(anna, eid, { p_kids: 1, p_extra_wait: true })).toBe('warte_kind');
  await db.rpc(ben, 'withdraw', { eid });
  await db.rpc(admin, 'admin_set_signup', { eid, uid: anna, mode: 'bus', p_kids: 1, p_hin: 0, p_rueck: 3 });
  expect((await post(db)).map(x => [x.an, x.betreff])).toEqual([
    ['admin@beispiel.test', 'Freier Busplatz: Kinderumzug'],
    ['anna@beispiel.test', 'Du hast einen Busplatz: Kinderumzug'],
  ]);
});

test('Admin ändert nur die Haltestelle, während ein Kind wartet: keine E-Mail', async ({ db }) => {
  await einschalten(db);
  const admin = await db.admin(), anna = await db.mitglied('Anna'), ben = await db.mitglied('Ben'), eid = await db.termin({ seats: 2 });
  await db.bus(anna, eid);
  await db.bus(ben, eid);
  expect(await db.bus(anna, eid, { p_kids: 1, p_extra_wait: true })).toBe('warte_kind');
  await db.rpc(admin, 'admin_set_signup', { eid, uid: anna, mode: 'bus', p_kids: 0, p_hin: 1, p_rueck: 3 });
  expect(await post(db)).toEqual([]);
});

test('wer E-Mails abbestellt hat, bekommt beim Nachrücken keine', async ({ db }) => {
  await einschalten(db);
  const admin = await db.admin(), anna = await db.mitglied('Anna', { notify: false }), eid = await db.termin({ seats: 0 });
  await db.bus(anna, eid);
  await db.c.query('update public.events set seats = 1 where id = $1', [eid]);
  await db.rpc(admin, 'admin_set_signup', { eid, uid: anna, mode: 'bus', p_hin: 0, p_rueck: 3 });
  expect((await post(db)).filter(x => x.an === 'anna@beispiel.test')).toEqual([]);
});

test('Registrierung: Manager werden benachrichtigt (nicht der Admin), danach die Person', async ({ db }) => {
  await einschalten(db);
  const admin = await db.admin(), neu = randomUUID();
  await db.verantwortlich();
  await db.c.query('insert into auth.users (id, email) values ($1, $2)', [neu, 'neu@beispiel.test']);
  await db.rpc(neu, 'complete_registration', { p_name: 'Neu Hier', p_grp: 'haes' });
  await db.rpc(admin, 'approve_member', { uid: neu });
  expect((await post(db)).map(x => [x.an, x.betreff])).toEqual([
    ['verantwortlich@beispiel.test', 'Neue Registrierung: Neu Hier'],
    ['neu@beispiel.test', 'Dein Zugang ist freigeschaltet'],
  ]);
});

test('Registrierung: höchstens 10 Hinweise pro Tag an die Manager', async ({ db }) => {
  await einschalten(db);
  await db.admin();
  await db.verantwortlich();
  for (let i = 0; i < 12; i++) {
    const neu = randomUUID();
    await db.c.query('insert into auth.users (id, email) values ($1, $2)', [neu, `neu${i}@beispiel.test`]);
    await db.rpc(neu, 'complete_registration', { p_name: 'Neu ' + i, p_grp: 'haes' });
  }
  expect((await post(db)).filter(x => x.betreff.startsWith('Neue Registrierung')).length).toBe(10);
});
