// Grenzen, die auch gelten, wenn jemand die Datenbank ohne die App anspricht.
import { expect, inTagen, test } from '../hilfe/db.mjs';

test('den eigenen Namen legt man nur einmal fest', async ({ db }) => {
  const anna = await db.mitglied('Anna');
  await expect(db.rpc(anna, 'complete_registration', { p_name: 'Vorstand', p_grp: 'haes' })).rejects.toThrow('schon_registriert');
  expect(await db.wert('select name from public.profiles where id = $1', [anna])).toBe('Anna');
});

test('vergangene Termine lassen sich nicht mehr buchen oder zurücknehmen, heutige schon', async ({ db }) => {
  const anna = await db.mitglied('Anna'), alt = await db.termin({ date: inTagen(-2) }), heute = await db.termin({ date: await db.wert(`select (now() at time zone 'Europe/Berlin')::date::text`) });
  await expect(db.bus(anna, alt)).rejects.toThrow('termin_vorbei');
  await expect(db.rpc(anna, 'withdraw', { eid: alt })).rejects.toThrow('termin_vorbei');
  expect(await db.bus(anna, heute)).toBe('bus');
});

test('nur Fahrten, die es gibt', async ({ db }) => {
  const anna = await db.mitglied('Anna'), eine = await db.termin(), zwei = await db.termin({ hin: '10:15|11:00' }), offen = await db.termin({ hin: '' });
  await expect(db.bus(anna, eine, { p_fahrt: 1 })).rejects.toThrow('fahrt_unbekannt');
  await expect(db.bus(anna, zwei, { p_fahrt: 2 })).rejects.toThrow('fahrt_unbekannt');
  expect(await db.bus(anna, zwei, { p_fahrt: 1 })).toBe('bus');
  expect(await db.bus(anna, offen)).toBe('bus');
});

test('höchstens 20 Buchungs-E-Mails pro Mitglied und Tag, Buchen geht weiter', async ({ db }) => {
  await db.c.query(`select vault.create_secret('test-schluessel', 'brevo_api_key')`);
  await db.c.query(`update public.settings set value = 'absender@beispiel.test' where key = 'sender_email'`);
  const anna = await db.mitglied('Anna'), ben = await db.mitglied('Ben'), eid = await db.termin();
  for (let i = 0; i < 25; i++) await db.bus(anna, eid);
  await db.bus(ben, eid);
  const mails = () => db.wert('select count(*)::int from net.http_request_queue');
  expect(await mails()).toBe(21);
  await db.c.query('update public.mail_counts set day = day - 1');  // ein Tag später
  await db.bus(anna, eid);
  expect(await mails()).toBe(22);
});

test('wer entfernt wird, steht auch nicht mehr auf der Mitgliederliste', async ({ db }) => {
  const admin = await db.admin(), anna = await db.mitglied('Anna');
  await db.rpc(admin, 'member_list_import', { p_rows: JSON.stringify([{ email: 'Anna@beispiel.test' }, { email: 'ben@beispiel.test' }]) });
  await db.rpc(admin, 'delete_member', { uid: anna });
  expect(await db.zeilen('select email from public.member_list')).toEqual([{ email: 'ben@beispiel.test' }]);
});

test('Abfahrtszeiten nehmen keine Sonderzeichen an', async ({ db }) => {
  await expect(db.termin({ hin: '<b>10:15' })).rejects.toThrow('events_zeiten_check');
});

test('zwei Admins können sich nicht gleichzeitig löschen', async ({ echt }) => {
  const a = await echt.konto('Admin Eins', { role: 'verantwortlich', approver: true }), b = await echt.konto('Admin Zwei', { role: 'verantwortlich', approver: true });
  const [ca, cb] = [await echt.verbindung(a), await echt.verbindung(b)];
  await Promise.all([ca.rpc('delete_me'), cb.rpc('delete_me')]);
  expect(await echt.wert('select count(*)::int from public.profiles where approver')).toBe(1);
});

test('Hinweise an Admins über freie Plätze: höchstens 5 pro Termin und Tag', async ({ db }) => {
  await db.c.query(`select vault.create_secret('test-schluessel', 'brevo_api_key')`);
  await db.c.query(`update public.settings set value = 'absender@beispiel.test' where key = 'sender_email'`);
  await db.admin();
  const anna = await db.mitglied('Anna'), ben = await db.mitglied('Ben', { notify: false }), eid = await db.termin({ seats: 1 });
  await db.bus(anna, eid);
  await db.bus(ben, eid);
  await db.c.query('delete from net.http_request_queue');
  for (let i = 0; i < 9; i++) await db.rpc(anna, 'book', { eid, mode: 'nicht' });
  expect(await db.wert('select count(*)::int from net.http_request_queue')).toBe(5);
});

test('Admins: Personen ohne Konto und Mitglieder nur auf Fahrten, die es gibt', async ({ db }) => {
  const admin = await db.admin(), anna = await db.mitglied('Anna'), eid = await db.termin();
  await expect(db.rpc(admin, 'admin_set_guest', { eid, gid: null, p_name: 'Opa Otto', mode: 'bus', p_fahrt: 3 })).rejects.toThrow('fahrt_unbekannt');
  await expect(db.rpc(admin, 'admin_set_signup', { eid, uid: anna, mode: 'bus', p_fahrt: 3 })).rejects.toThrow('fahrt_unbekannt');
});

test('Personen ohne Konto: nur Verantwortliche sehen sie, nur Admins ändern sie', async ({ db }) => {
  const admin = await db.admin(), chef = await db.verantwortlich(), anna = await db.mitglied('Anna'), offen = await db.mitglied('Offen', { status: 'offen' }), eid = await db.termin();
  const gid = await db.rpc(admin, 'admin_set_guest', { eid, gid: null, p_name: 'Opa Otto', mode: 'bus' });
  for (const [wer, n] of [[admin, 1], [chef, 1], [anna, 0], [offen, 0]]) expect((await db.als(wer, 'select * from public.guests')).rowCount).toBe(n);
  for (const wer of [chef, anna, offen]) {
    await expect(db.rpc(wer, 'admin_set_guest', { eid, gid, p_name: 'Falsch', mode: 'nicht' })).rejects.toThrow('keine_berechtigung');
    await expect(db.rpc(wer, 'admin_set_signup', { eid, uid: anna, mode: 'nicht' })).rejects.toThrow('keine_berechtigung');
    await expect(db.als(wer, 'delete from public.guests')).rejects.toThrow('permission denied');
  }
});
