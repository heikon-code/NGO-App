// Rolle Vorstand: sieht die Verwaltung (Namen, Buchungen, verborgene Termine), ändert dort aber nichts.
import { expect, test } from '../hilfe/db.mjs';

test('Vorstand sieht Teilnehmer, Gäste und verborgene Termine', async ({ db }) => {
  const admin = await db.admin(), vor = await db.mitglied('Vera', { role: 'vorstand' }), anna = await db.mitglied('Anna');
  const eid = await db.termin(), geheim = await db.termin({ visible: false });
  await db.bus(anna, eid);
  await db.rpc(admin, 'admin_set_guest', { eid, gid: null, p_name: 'Opa Otto', mode: 'bus', p_hin: 0, p_rueck: 3 });
  expect((await db.als(vor, 'select user_id from public.signups')).rowCount).toBe(1);
  expect((await db.als(vor, 'select name from public.guests')).rows).toEqual([{ name: 'Opa Otto' }]);
  expect((await db.als(vor, 'select id from public.events where id = $1', [geheim])).rowCount).toBe(1);
  expect((await db.als(vor, 'select id from public.profiles')).rowCount).toBeGreaterThan(2);
  // Abmeldungen sieht der Vorstand auch, ändern kann er sie nicht
  await db.c.query(`update public.events set date = current_date + 1 where id = $1`, [eid]);
  await db.rpc(anna, 'withdraw', { eid });
  const vorher = await db.wert('select count(*)::int from public.cancellations');
  expect((await db.als(vor, 'select user_id from public.cancellations')).rowCount).toBe(vorher);
  await expect(db.als(vor, 'delete from public.cancellations')).rejects.toThrow('permission denied');
});

test('Vorstand ändert nichts: keine Termine, keine Anmeldungen anderer, keine Mitglieder', async ({ db }) => {
  const vor = await db.mitglied('Vera', { role: 'vorstand' }), anna = await db.mitglied('Anna'), eid = await db.termin({ seats: 10 });
  await db.bus(anna, eid);
  await expect(db.als(vor, `insert into public.events (date, title) values (current_date + 3, 'Neu')`)).rejects.toThrow();
  await db.als(vor, 'update public.events set seats = 99, visible = false where id = $1', [eid]);
  await db.als(vor, 'delete from public.events where id = $1', [eid]);
  expect(await db.zeilen('select seats, visible from public.events where id = $1', [eid])).toEqual([{ seats: 10, visible: true }]);
  await expect(db.rpc(vor, 'admin_set_signup', { eid, uid: anna, mode: 'nicht' })).rejects.toThrow('keine_berechtigung');
  await expect(db.rpc(vor, 'admin_set_guest', { eid, gid: null, p_name: 'Gast', mode: 'bus', p_hin: 0 })).rejects.toThrow('keine_berechtigung');
  await expect(db.rpc(vor, 'set_member', { uid: anna, p_grp: 'guggi' })).rejects.toThrow('keine_berechtigung');
  await expect(db.rpc(vor, 'set_member', { uid: anna, p_role: 'verantwortlich' })).rejects.toThrow('keine_berechtigung');
  await expect(db.rpc(vor, 'delete_member', { uid: anna })).rejects.toThrow('keine_berechtigung');
  await expect(db.rpc(vor, 'clear_season', { before: '2030-01-01' })).rejects.toThrow('keine_berechtigung');
});

test('Vorstand bucht für sich selbst wie jedes Mitglied', async ({ db }) => {
  const vor = await db.mitglied('Vera', { role: 'vorstand' }), eid = await db.termin();
  expect(await db.bus(vor, eid)).toBe('bus');
  await db.rpc(vor, 'withdraw', { eid });
  expect(await db.anmeldung(eid, vor)).toBeUndefined();
});

test('Admin vergibt die Rollen Vorstand und Admin, Vorstand schaltet nie frei', async ({ db }) => {
  const admin = await db.admin(), anna = await db.mitglied('Anna'), neu = await db.mitglied('Neu', { status: 'offen' });
  await db.rpc(admin, 'set_member', { uid: anna, p_role: 'vorstand', p_approver: true });
  expect(await db.zeilen('select role, approver from public.profiles where id = $1', [anna])).toEqual([{ role: 'vorstand', approver: false }]);
  // Admin-Recht ohne Rolle: wird zusammen mit der Rolle Manager gespeichert, nie als Vorstand
  await db.rpc(admin, 'set_member', { uid: anna, p_approver: true });
  expect(await db.zeilen('select role, approver from public.profiles where id = $1', [anna])).toEqual([{ role: 'verantwortlich', approver: true }]);
  await db.rpc(admin, 'set_member', { uid: anna, p_role: 'vorstand' });
  await db.rpc(admin, 'set_member', { uid: anna, p_role: 'verantwortlich', p_approver: true });
  expect(await db.zeilen('select role, approver from public.profiles where id = $1', [anna])).toEqual([{ role: 'verantwortlich', approver: true }]);
  await db.rpc(admin, 'approve_member', { uid: neu, p_role: 'vorstand' });
  expect(await db.wert('select role from public.profiles where id = $1', [neu])).toBe('vorstand');
  await expect(db.rpc(admin, 'set_member', { uid: admin, p_role: 'mitglied' })).rejects.toThrow('eigene_rechte');
});

test('Admin schaltet einzelne Rechte für den Vorstand frei', async ({ db }) => {
  const admin = await db.admin(), vor = await db.mitglied('Vera', { role: 'vorstand' }), anna = await db.mitglied('Anna'), eid = await db.termin({ seats: 10 });
  await db.bus(anna, eid);
  expect(await db.wert('select public.vorstand_rechte()')).toEqual({ termine: false, teilnehmer: false });
  await expect(db.rpc(vor, 'set_vorstand_rechte', { p_termine: true, p_teilnehmer: true })).rejects.toThrow('keine_berechtigung');
  await db.rpc(admin, 'set_vorstand_rechte', { p_termine: true, p_teilnehmer: false });
  await db.als(vor, 'update public.events set seats = 20 where id = $1', [eid]);
  expect(await db.wert('select seats from public.events where id = $1', [eid])).toBe(20);
  await expect(db.rpc(vor, 'admin_set_signup', { eid, uid: anna, mode: 'ohne' })).rejects.toThrow('keine_berechtigung');
  await db.rpc(admin, 'set_vorstand_rechte', { p_termine: false, p_teilnehmer: true });
  await db.rpc(vor, 'admin_set_signup', { eid, uid: anna, mode: 'ohne' });
  expect((await db.anmeldung(eid, anna)).hin).toBeNull();
  await db.als(vor, 'update public.events set seats = 30 where id = $1', [eid]);
  expect(await db.wert('select seats from public.events where id = $1', [eid])).toBe(20);
  // Rollen vergeben bleibt beim Admin
  await expect(db.rpc(vor, 'set_member', { uid: anna, p_role: 'vorstand' })).rejects.toThrow('keine_berechtigung');
});
