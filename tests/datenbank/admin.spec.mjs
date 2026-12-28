// Admins bearbeiten Anmeldungen und tragen Personen ohne App-Konto ein
import { expect, test } from '../hilfe/db.mjs';

const gast = (db, eid) => db.zeilen('select * from public.guests where event_id = $1 order by created_at', [eid]);

test('Gast ohne Konto: zählt im Bus, auf der Warteliste und in den Zahlen', async ({ db }) => {
  const admin = await db.admin(), anna = await db.mitglied('Anna'), eid = await db.termin({ seats: 3 });
  const gid = await db.rpc(admin, 'admin_set_guest', { eid, gid: null, p_name: 'Opa Otto', mode: 'bus', p_kids: 1, p_hin: 1, p_rueck: 2 });
  expect(await db.belegt(eid)).toBe(2);
  const [st] = (await db.als(anna, 'select * from public.event_stats() where event_id = $1', [eid])).rows;
  expect(st).toMatchObject({ used: 2, an: 1, kids: 1, bus: 1 });
  await db.bus(anna, eid);
  await expect(db.rpc(admin, 'admin_set_guest', { eid, gid: null, p_name: 'Zu Viel', mode: 'bus', p_hin: 0 })).rejects.toThrow('zu_wenig_plaetze');
  await db.rpc(admin, 'admin_set_guest', { eid, gid: null, p_name: 'Wart Ende', mode: 'warte', p_hin: 0 });
  const ben = await db.mitglied('Ben');
  await db.rpc(anna, 'withdraw', { eid });
  expect(await db.bus(ben, eid), 'ein wartender Gast wird nicht übersprungen').toBe('warte');
  await db.rpc(admin, 'admin_set_guest', { eid, gid, p_name: 'Opa Otto', mode: 'ohne', p_kids: 0 });
  expect((await gast(db, eid))[0]).toMatchObject({ name: 'Opa Otto', status: 'an', hin: null });
  await db.rpc(admin, 'admin_set_guest', { eid, gid, p_name: 'Opa Otto', mode: 'nicht' });
  expect((await gast(db, eid)).map(g => g.name)).toEqual(['Wart Ende']);
});

test('Gäste: Namen sehen nur Verantwortliche, ändern nur Admins, keine E-Mails, Saison räumt auf', async ({ db }) => {
  const admin = await db.admin(), chef = await db.verantwortlich(), anna = await db.mitglied('Anna'), eid = await db.termin();
  await db.c.query(`select vault.create_secret('test-schluessel', 'brevo_api_key')`);
  await db.c.query(`update public.settings set value = 'absender@beispiel.test' where key = 'sender_email'`);
  await db.rpc(admin, 'admin_set_guest', { eid, gid: null, p_name: 'Gast Gabi', mode: 'bus', p_hin: 0 });
  expect(await db.wert('select count(*)::int from net.http_request_queue')).toBe(0);
  expect((await db.als(anna, 'select * from public.guests')).rows).toEqual([]);
  expect((await db.als(chef, 'select name from public.guests')).rows).toEqual([{ name: 'Gast Gabi' }]);
  await expect(db.rpc(chef, 'admin_set_guest', { eid, gid: null, p_name: 'X Y', mode: 'bus', p_hin: 0 })).rejects.toThrow('keine_berechtigung');
  await expect(db.als(admin, `insert into public.guests (event_id, name, status) values ($1, 'Direkt', 'an')`, [eid])).rejects.toThrow();
  await db.c.query(`update public.events set date = current_date - 10 where id = $1`, [eid]);
  await db.rpc(admin, 'clear_season', { before: new Date().toISOString().slice(0, 10) });
  expect(await gast(db, eid)).toEqual([]);
});

test('Admin meldet ein Mitglied ab: steht nicht in der Abmeldeliste, Mitglied bekommt E-Mail', async ({ db }) => {
  const admin = await db.admin(), anna = await db.mitglied('Anna'), eid = await db.termin();
  await db.c.query(`select vault.create_secret('test-schluessel', 'brevo_api_key')`);
  await db.c.query(`update public.settings set value = 'absender@beispiel.test' where key = 'sender_email'`);
  await db.bus(anna, eid);
  await db.rpc(admin, 'admin_set_signup', { eid, uid: anna, mode: 'nicht' });
  expect((await db.anmeldung(eid, anna)).status).toBe('ab');
  expect(await db.wert('select count(*)::int from public.cancellations where event_id = $1', [eid])).toBe(0);
  const betreff = await db.wert(`select convert_from(body, 'utf8')::jsonb->>'subject' from net.http_request_queue order by id desc limit 1`);
  expect(betreff).toContain('Deine Anmeldung wurde geändert');
});
