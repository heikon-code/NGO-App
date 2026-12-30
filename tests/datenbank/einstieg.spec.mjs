// Einstiegsliste am Tag der Fahrt
import { expect, test } from '../hilfe/db.mjs';

test('Einstiegsliste: Vorstand, Manager und Admins haken ab, Mitglieder nicht', async ({ db }) => {
  const admin = await db.admin(), chef = await db.verantwortlich(), vor = await db.mitglied('Vera', { role: 'vorstand' }), anna = await db.mitglied('Anna'), ben = await db.mitglied('Ben');
  const eid = await db.termin({ seats: 10 });
  await db.rpc(anna, 'book', { eid, mode: 'bus', p_hin: 0, p_rueck: 2 });
  const gid = await db.rpc(admin, 'admin_set_guest', { eid, gid: null, p_name: 'Opa Otto', mode: 'bus', p_hin: 1 });

  await expect(db.rpc(anna, 'set_checkin', { eid, p_dir: 'hin', p_on: true, uid: anna })).rejects.toThrow('keine_berechtigung');
  await expect(db.rpc(vor, 'set_checkin', { eid, p_dir: 'hin', p_on: true, uid: ben })).rejects.toThrow('nicht_im_bus');
  await expect(db.rpc(vor, 'set_checkin', { eid, p_dir: 'quer', p_on: true, uid: anna })).rejects.toThrow('ungueltig');

  // Zwei Helfer haken gleichzeitig dieselbe Person ab: ein Eintrag, kein Fehler
  await Promise.all([db.rpc(vor, 'set_checkin', { eid, p_dir: 'hin', p_on: true, uid: anna }), db.rpc(chef, 'set_checkin', { eid, p_dir: 'hin', p_on: true, uid: anna })]);
  await db.rpc(admin, 'set_checkin', { eid, p_dir: 'hin', p_on: true, gid });
  expect(await db.wert('select count(*)::int from public.checkins where event_id = $1', [eid])).toBe(2);

  for (const [wer, n] of [[admin, 2], [chef, 2], [vor, 2], [anna, 1], [ben, 0]]) expect((await db.als(wer, 'select * from public.checkins')).rowCount).toBe(n);
  await expect(db.als(vor, 'delete from public.checkins')).rejects.toThrow('permission denied');

  await db.rpc(vor, 'set_checkin', { eid, p_dir: 'hin', p_on: false, uid: anna });
  await db.rpc(vor, 'set_checkin', { eid, p_dir: 'hin', p_on: false, uid: anna });
  expect(await db.wert('select count(*)::int from public.checkins where event_id = $1', [eid])).toBe(1);

  await db.rpc(admin, 'clear_season', { before: '2100-01-01' });
  expect(await db.wert('select count(*)::int from public.checkins')).toBe(0);
});

test('Einstiegsliste: Rückfahrt nur mit gebuchter Rückfahrt, Absagen nehmen den Haken weg', async ({ db }) => {
  const admin = await db.admin(), vor = await db.mitglied('Vera', { role: 'vorstand' }), anna = await db.mitglied('Anna'), ben = await db.mitglied('Ben');
  const eid = await db.termin({ seats: 10 });
  await db.rpc(anna, 'book', { eid, mode: 'bus', p_hin: 0, p_rueck: 2 });
  await db.rpc(ben, 'book', { eid, mode: 'bus', p_hin: 0 });
  await expect(db.rpc(vor, 'set_checkin', { eid, p_dir: 'rueck', p_on: true, uid: ben })).rejects.toThrow('nicht_im_bus');
  for (const d of ['hin', 'rueck']) await db.rpc(vor, 'set_checkin', { eid, p_dir: d, p_on: true, uid: anna });
  await db.rpc(admin, 'admin_set_signup', { eid, uid: anna, mode: 'bus', p_hin: 0, p_rueck: null });
  expect(await db.zeilen('select dir from public.checkins where user_id = $1', [anna])).toEqual([{ dir: 'hin' }]);
  await db.rpc(anna, 'book', { eid, mode: 'nicht', p_why: 'krank' });
  await db.rpc(anna, 'book', { eid, mode: 'bus', p_hin: 0, p_rueck: 2 });
  expect(await db.wert('select count(*)::int from public.checkins where user_id = $1', [anna])).toBe(0);
  const gid = await db.rpc(admin, 'admin_set_guest', { eid, gid: null, p_name: 'Opa Otto', mode: 'bus', p_hin: 1 });
  await db.rpc(vor, 'set_checkin', { eid, p_dir: 'hin', p_on: true, gid });
  await db.rpc(admin, 'admin_set_guest', { eid, gid, p_name: 'Opa Otto', mode: 'ohne' });
  expect(await db.wert('select count(*)::int from public.checkins where guest_id = $1', [gid])).toBe(0);
});
