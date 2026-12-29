// Anmeldungen aus einer Liste übernehmen
import { randomUUID } from 'node:crypto';
import { expect, test } from '../hilfe/db.mjs';

const zeile = (eid, felder) => ({ eid, mode: 'bus', kids: 0, hin: 0, rueck: 3, fahrt: 0, ...felder });

test('Import: Mitglieder per E-Mail, andere als nicht registriert, ohne E-Mails, ohne Doppelte', async ({ db }) => {
  await db.c.query(`select vault.create_secret('test-schluessel', 'brevo_api_key')`);
  await db.c.query(`update public.settings set value = 'absender@beispiel.test' where key = 'sender_email'`);
  const admin = await db.admin(), anna = await db.mitglied('Anna'), eid = await db.termin({ seats: 10, kids: true });
  const rows = [
    zeile(eid, { email: 'ANNA@beispiel.test', name: 'Anna', kids: 1 }),
    zeile(eid, { email: 'otto@beispiel.test', name: 'Otto Opa', mode: 'warte' }),
    zeile(eid, { name: 'Ida Ohnemail', mode: 'ohne' }),
  ];
  expect(await db.rpc(admin, 'import_signups', { p_rows: JSON.stringify(rows) })).toEqual({ mitglieder: 1, ohne_konto: 2, hatte_abgesagt: 0 });
  expect(await db.rpc(admin, 'import_signups', { p_rows: JSON.stringify(rows) })).toEqual({ mitglieder: 1, ohne_konto: 2, hatte_abgesagt: 0 });
  expect(await db.anmeldung(eid, anna)).toMatchObject({ status: 'an', kids: 1, hin: 0, rueck: 3 });
  expect(await db.zeilen('select name, email, status, hin from public.guests order by name')).toEqual([
    { name: 'Ida Ohnemail', email: null, status: 'an', hin: null },
    { name: 'Otto Opa', email: 'otto@beispiel.test', status: 'warte', hin: 0 },
  ]);
  expect(await db.wert('select count(*)::int from net.http_request_queue')).toBe(0);
});

test('Import prüft Rechte, Termin, Haltestellen und alles oder nichts', async ({ db }) => {
  const admin = await db.admin(), anna = await db.mitglied('Anna'), vor = await db.mitglied('Vera', { role: 'vorstand' }), eid = await db.termin();
  const gut = zeile(eid, { name: 'Gast Eins' });
  await expect(db.rpc(anna, 'import_signups', { p_rows: JSON.stringify([gut]) })).rejects.toThrow('keine_berechtigung');
  await expect(db.rpc(vor, 'import_signups', { p_rows: JSON.stringify([gut]) })).rejects.toThrow('keine_berechtigung');
  const chef = await db.verantwortlich();
  await expect(db.rpc(chef, 'import_signups', { p_rows: JSON.stringify([zeile(eid, { name: 'Gast Zwei', hin: 9 })]) })).rejects.toThrow('haltestelle_unbekannt');
  await expect(db.rpc(admin, 'import_signups', { p_rows: JSON.stringify([gut, zeile(eid, { name: 'Gast Zwei', hin: 9 })]) })).rejects.toThrow('haltestelle_unbekannt');
  await expect(db.rpc(admin, 'import_signups', { p_rows: JSON.stringify([zeile(999999, { name: 'X Y' })]) })).rejects.toThrow('termin_unbekannt');
  await expect(db.rpc(admin, 'import_signups', { p_rows: JSON.stringify([zeile(eid, { uid: randomUUID(), name: 'X Y' })]) })).rejects.toThrow('nicht_gefunden');
  expect(await db.wert('select count(*)::int from public.guests')).toBe(0);
});

test('nicht registrierte Person registriert sich später: Anmeldung wandert zum Konto', async ({ db }) => {
  const admin = await db.admin(), eid = await db.termin();
  await db.rpc(admin, 'import_signups', { p_rows: JSON.stringify([zeile(eid, { name: 'Neu Hier', email: 'neu@beispiel.test', mode: 'warte' })]) });
  const neu = await db.mitglied('Neu', { status: 'offen' });
  await db.c.query('update public.profiles set status = $2 where id = $1', [neu, 'aktiv']);
  expect(await db.anmeldung(eid, neu)).toMatchObject({ status: 'warte', hin: 0 });
  expect(await db.wert('select count(*)::int from public.guests')).toBe(0);
});

test('Import: Gast ohne E-Mail bekommt später seine Adresse, kein zweiter Eintrag', async ({ db }) => {
  const admin = await db.admin(), eid = await db.termin();
  await db.rpc(admin, 'import_signups', { p_rows: JSON.stringify([zeile(eid, { name: 'Otto Opa' })]) });
  await db.rpc(admin, 'import_signups', { p_rows: JSON.stringify([zeile(eid, { name: 'otto opa', email: 'otto@beispiel.test', kids: 0 })]) });
  expect(await db.zeilen('select name, email from public.guests')).toEqual([{ name: 'otto opa', email: 'otto@beispiel.test' }]);
});

test('Import meldet niemanden wieder an, der selbst abgesagt hat', async ({ db }) => {
  const admin = await db.admin(), anna = await db.mitglied('Anna'), eid = await db.termin();
  await db.rpc(anna, 'book', { eid, mode: 'nicht', p_why: 'krank' });
  const r = await db.rpc(admin, 'import_signups', { p_rows: JSON.stringify([zeile(eid, { uid: anna, name: 'Anna' })]) });
  expect(r).toEqual({ mitglieder: 0, ohne_konto: 0, hatte_abgesagt: 1 });
  expect((await db.anmeldung(eid, anna)).status).toBe('ab');
});
