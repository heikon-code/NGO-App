// Wer darf was sehen und ändern? Geprüft wird mit den echten Datenbankrechten der App.
import { expect, test } from '../hilfe/db.mjs';

const TABELLEN = ['settings', 'profiles', 'events', 'signups', 'member_list', 'cancellations', 'guests', 'mail_counts', 'checkins'];

async function verein(db) {
  const admin = await db.admin(), chef = await db.verantwortlich(), anna = await db.mitglied('Anna'), ben = await db.mitglied('Ben');
  const eid = await db.termin();
  for (const u of [anna, ben]) { await db.bus(u, eid); await db.rpc(u, 'book', { eid, mode: 'nicht', p_why: 'privat' }); }
  await db.rpc(admin, 'member_list_import', { p_rows: JSON.stringify([{ email: 'x@beispiel.test' }]) });
  return { admin, chef, anna, ben, eid };
}
const anzahl = async (db, uid, t) => (await db.als(uid, `select * from public.${t}`)).rowCount;

test('ohne Anmeldung ist gar nichts erreichbar', async ({ db }) => {
  await verein(db);
  for (const t of TABELLEN) await expect(anzahl(db, null, t), t).rejects.toThrow('permission denied');
});

test('Mitglieder sehen nur ihre eigenen Daten', async ({ db }) => {
  const { anna } = await verein(db);
  expect((await db.als(anna, 'select id from public.profiles')).rows).toEqual([{ id: anna }]);
  expect((await db.als(anna, 'select user_id from public.signups')).rows).toEqual([{ user_id: anna }]);
  expect((await db.als(anna, 'select user_id from public.cancellations')).rows).toEqual([{ user_id: anna }]);
  expect(await anzahl(db, anna, 'events')).toBe(1);
});

test('Manager sehen Teilnehmer, die Abmeldeliste und die Mitgliederliste', async ({ db }) => {
  const { chef } = await verein(db);
  expect(await anzahl(db, chef, 'profiles')).toBe(4);
  expect(await anzahl(db, chef, 'signups')).toBe(2);
  expect(await anzahl(db, chef, 'cancellations')).toBe(2);
  expect(await db.rpc(chef, 'member_list_count')).toBe(1);
});

test('Admins sehen auch die Abmeldeliste', async ({ db }) => {
  const { admin } = await verein(db);
  expect(await anzahl(db, admin, 'cancellations')).toBe(2);
});

test('Einstellungen und Mitgliederliste sind für niemanden direkt lesbar', async ({ db }) => {
  const { admin } = await verein(db);
  for (const t of ['settings', 'member_list', 'mail_counts']) await expect(anzahl(db, admin, t), t).rejects.toThrow('permission denied');
});

test('niemand kann sich selbst Rechte geben', async ({ db }) => {
  const { anna, chef } = await verein(db);
  for (const s of ["status = 'aktiv'", "role = 'verantwortlich'", 'approver = true', "name = 'Chef'"])
    await expect(db.als(anna, `update public.profiles set ${s} where id = '${anna}'`), s).rejects.toThrow('permission denied');
  await expect(db.rpc(anna, 'set_member', { uid: anna, p_role: 'verantwortlich' })).rejects.toThrow('keine_berechtigung');
  await expect(db.rpc(chef, 'set_member', { uid: chef, p_approver: true })).rejects.toThrow('keine_berechtigung');
  await expect(db.rpc(chef, 'set_member', { uid: anna, p_approver: true })).rejects.toThrow('keine_berechtigung');
});

test('E-Mail-Einstellung: eigene ja, fremde nein', async ({ db }) => {
  const { anna, ben } = await verein(db);
  const r = await db.als(anna, 'update public.profiles set notify_email = false');
  expect(r.rowCount).toBe(1);
  expect(await db.wert('select notify_email from public.profiles where id = $1', [ben])).toBe(true);
});

test('Mitglieder können Termine und Anmeldungen nicht direkt ändern', async ({ db }) => {
  const { anna, eid } = await verein(db);
  await expect(db.als(anna, "insert into public.events (date, title) values (current_date, 'Falsch')")).rejects.toThrow('row-level security');
  expect((await db.als(anna, "update public.events set title = 'Falsch'")).rowCount).toBe(0);
  expect((await db.als(anna, 'delete from public.events')).rowCount).toBe(0);
  await expect(db.als(anna, "update public.signups set status = 'an'")).rejects.toThrow('permission denied');
  await expect(db.als(anna, 'insert into public.signups (event_id, user_id, status) values ($1, $2, $3)', [eid, anna, 'an'])).rejects.toThrow('permission denied');
});

test('Verantwortliche können Termine anlegen, ändern und löschen', async ({ db }) => {
  const { chef } = await verein(db);
  const { rows: [{ id }] } = await db.als(chef, "insert into public.events (date, title) values (current_date + 9, 'Neu') returning id");
  expect((await db.als(chef, "update public.events set title = 'Anders' where id = $1", [id])).rowCount).toBe(1);
  expect((await db.als(chef, 'delete from public.events where id = $1', [id])).rowCount).toBe(1);
});

test('Verwaltungsfunktionen sind für Mitglieder gesperrt', async ({ db }) => {
  const { anna, ben } = await verein(db);
  for (const [f, a] of [['delete_member', { uid: ben }], ['set_member', { uid: ben, p_grp: 'guggi' }], ['clear_season', { before: '2099-01-01' }],
    ['member_list_import', { p_rows: '[]' }], ['member_list_clear', {}]])
    await expect(db.rpc(anna, f, a), f).rejects.toThrow('keine_berechtigung');
  expect(await db.rpc(anna, 'member_list_count')).toBeNull();
});

test('Manager verwalten Mitglieder und Vorstand, ernennen aber keine Manager oder Admins', async ({ db }) => {
  const { chef, anna, ben } = await verein(db);
  const chef2 = await db.verantwortlich('Zweiter');
  await expect(db.rpc(chef, 'set_member', { uid: anna, p_role: 'verantwortlich' })).rejects.toThrow('keine_berechtigung');
  await expect(db.rpc(chef, 'set_member', { uid: anna, p_approver: true })).rejects.toThrow('keine_berechtigung');
  await expect(db.rpc(chef, 'set_member', { uid: chef2, p_role: 'mitglied' })).rejects.toThrow('keine_berechtigung');
  await expect(db.rpc(chef, 'delete_member', { uid: chef2 })).rejects.toThrow('keine_berechtigung');
  await db.rpc(chef, 'set_member', { uid: anna, p_grp: 'guggi', p_role: 'vorstand' });
  expect(await db.zeilen('select grp, role, approver from public.profiles where id = $1', [anna])).toEqual([{ grp: 'guggi', role: 'vorstand', approver: false }]);
  await db.rpc(chef, 'set_member', { uid: anna, p_role: 'mitglied' });
  await db.rpc(chef, 'set_vorstand_rechte', { p_termine: true, p_teilnehmer: false });
  await db.rpc(chef, 'member_list_clear', {});
  await db.rpc(chef, 'delete_member', { uid: ben });
  expect(await db.wert('select count(*)::int from public.profiles where id = $1', [ben])).toBe(0);
  await db.rpc(chef, 'clear_season', { before: '2000-01-01' });
});

test('Manager nehmen auch einem Mitglied mit Admin-Recht nichts weg, Admin-Recht heißt immer Manager', async ({ db }) => {
  const { admin, chef, anna } = await verein(db);
  await db.c.query('update public.profiles set approver = true where id = $1', [anna]);
  await expect(db.rpc(chef, 'set_member', { uid: anna, p_role: 'mitglied' })).rejects.toThrow('keine_berechtigung');
  await expect(db.rpc(chef, 'delete_member', { uid: anna })).rejects.toThrow('keine_berechtigung');
  const ben = await db.mitglied('Bert', { role: 'vorstand' });
  await db.rpc(admin, 'set_member', { uid: ben, p_approver: true });
  expect(await db.zeilen('select role, approver from public.profiles where id = $1', [ben])).toEqual([{ role: 'verantwortlich', approver: true }]);
});

test('normale Verantwortliche können Admins weder entfernen noch herabstufen', async ({ db }) => {
  const { admin, chef } = await verein(db);
  await expect.soft(db.rpc(chef, 'delete_member', { uid: admin }), 'entfernen').rejects.toThrow('keine_berechtigung');
  await expect.soft(db.rpc(chef, 'set_member', { uid: admin, p_role: 'mitglied' }), 'herabstufen').rejects.toThrow('keine_berechtigung');
});

test('Admins können andere Admins verwalten, Herabstufen nimmt auch das Admin-Recht', async ({ db }) => {
  const { admin, chef } = await verein(db);
  const zwei = await db.admin('Admin2'), rechte = id => db.zeilen('select role, approver from public.profiles where id = $1', [id]).then(z => z[0]);
  await db.rpc(admin, 'set_member', { uid: zwei, p_role: 'mitglied' });
  expect(await rechte(zwei)).toEqual({ role: 'mitglied', approver: false });
  await db.rpc(admin, 'set_member', { uid: chef, p_approver: true });
  expect(await rechte(chef)).toEqual({ role: 'verantwortlich', approver: true });
  await db.rpc(admin, 'delete_member', { uid: chef });
  expect(await rechte(chef)).toBeUndefined();
});

// Fängt neue Tabellen und Funktionen ab, bei denen der Zugriffsschutz vergessen wurde
test('jede Tabelle hat Zugriffsregeln, jede Funktion ist bewusst freigegeben', async ({ db }) => {
  expect(await db.zeilen(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r','p') and not relrowsecurity`)).toEqual([]);
  const frei = rolle => db.zeilen(`select distinct proname from pg_proc where pronamespace = 'public'::regnamespace
    and prorettype <> 'trigger'::regtype and has_function_privilege($1, oid, 'execute') order by 1`, [rolle]).then(z => z.map(x => x.proname));
  expect(await frei('anon')).toEqual([]);
  expect(await frei('authenticated')).toEqual([
    'admin_set_guest', 'admin_set_signup', 'approve_member', 'book', 'clear_season', 'complete_registration', 'delete_me', 'delete_member', 'drop_extra', 'event_stats', 'html_esc', 'import_signups', 'me_active', 'me_approver', 'me_resp', 'me_view', 'member_list_clear', 'member_list_count', 'member_list_import', 'reject_member', 'set_checkin', 'set_member', 'set_vorstand_rechte', 'vorstand_darf', 'vorstand_rechte', 'withdraw']);
});
