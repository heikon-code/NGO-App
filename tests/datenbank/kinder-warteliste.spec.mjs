// Warteliste für weitere Kinder: Die bestehende Buchung bleibt immer fest
import { expect, test } from '../hilfe/db.mjs';

const sig = (db, eid, uid) => db.anmeldung(eid, uid);
const voll = async db => {
  const anna = await db.mitglied('Anna'), ben = await db.mitglied('Ben'), eid = await db.termin({ seats: 3 });
  await db.bus(anna, eid, { p_kids: 1 });                 // Anna + 1 Kind = 2 Plätze
  await db.bus(ben, eid);                                  // Ben = 1 Platz, Bus voll
  return { anna, ben, eid };
};

test('weiteres Kind bei vollem Bus: Buchung bleibt, Kind wartet', async ({ db }) => {
  const { anna, eid } = await voll(db);
  await expect(db.bus(anna, eid, { p_kids: 2 })).rejects.toThrow('zu_wenig_plaetze');
  expect(await db.bus(anna, eid, { p_kids: 2, p_extra_wait: true })).toBe('warte_kind');
  expect(await sig(db, eid, anna)).toMatchObject({ status: 'an', kids: 1, extra: 1, extra_offer_at: null });
  expect(await db.belegt(eid)).toBe(3);
  const [st] = await db.zeilen('select * from public.event_stats() where event_id = $1', [eid]).catch(async () =>
    (await db.als(anna, 'select * from public.event_stats() where event_id = $1', [eid])).rows);
  expect(st.extra_warte).toBe(1);
});

test('Platz wird frei: kein automatisches Nachrücken, Admin teilt dem Kind den Platz zu', async ({ db }) => {
  const { anna, ben, eid } = await voll(db);
  const admin = await db.admin();
  await db.bus(anna, eid, { p_kids: 2, p_extra_wait: true });
  await db.rpc(ben, 'withdraw', { eid });
  expect(await sig(db, eid, anna)).toMatchObject({ kids: 1, extra: 1 });
  await db.rpc(admin, 'admin_set_signup', { eid, uid: anna, mode: 'bus', p_kids: 2, p_hin: 0, p_rueck: 3 });
  expect(await sig(db, eid, anna)).toMatchObject({ status: 'an', kids: 2, extra: 0, extra_at: null });
  expect(await db.belegt(eid)).toBe(3);
});

test('Wunsch zurückziehen: die Buchung bleibt', async ({ db }) => {
  const { anna, eid } = await voll(db);
  await db.bus(anna, eid, { p_kids: 2, p_extra_wait: true });
  await db.rpc(anna, 'drop_extra', { eid });
  expect(await sig(db, eid, anna)).toMatchObject({ status: 'an', kids: 1, extra: 0 });
});

test('solange andere warten, kommt ein weiteres Kind hinten an statt direkt zu buchen', async ({ db }) => {
  const { anna, ben, eid } = await voll(db);
  const cara = await db.mitglied('Cara');
  await db.bus(cara, eid);                                  // Cara wartet zuerst
  await db.c.query(`update public.signups set created_at = now() - interval '1 hour' where user_id = $1`, [cara]);
  await db.rpc(ben, 'withdraw', { eid });                   // 1 Platz frei, Cara wartet
  await expect(db.bus(anna, eid, { p_kids: 2 })).rejects.toThrow('warteliste_zuerst');
  expect(await db.bus(anna, eid, { p_kids: 2, p_extra_wait: true })).toBe('warte_kind');
  const pos = uid => db.als(uid, 'select my_wait_pos from public.event_stats() where event_id = $1', [eid]).then(r => r.rows[0].my_wait_pos);
  expect(await pos(cara)).toBe(1);
  expect(await pos(anna)).toBe(2);
});

test('Kindergrenze gilt auch für die Warteliste, Absage löscht den Wunsch', async ({ db }) => {
  const { anna, eid } = await voll(db);
  await db.c.query('update public.profiles set kids_u16 = 1 where id = $1', [anna]);
  await expect(db.bus(anna, eid, { p_kids: 2, p_extra_wait: true })).rejects.toThrow('zu_viele_kinder');
  await db.c.query('update public.profiles set kids_u16 = 4 where id = $1', [anna]);
  await db.bus(anna, eid, { p_kids: 3, p_extra_wait: true });
  expect((await sig(db, eid, anna)).extra).toBe(2);
  await db.rpc(anna, 'book', { eid, mode: 'nicht' });
  expect(await sig(db, eid, anna)).toMatchObject({ status: 'ab', extra: 0, extra_at: null });
});
