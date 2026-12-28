import { expect, test } from '../hilfe/db.mjs';

test('Kinder: nicht mehr als im Profil angegeben', async ({ db }) => {
  const anna = await db.mitglied('Anna', { kids: 2 }), eid = await db.termin();
  expect(await db.bus(anna, eid, { p_kids: 2 })).toBe('bus');
  await expect(db.bus(anna, eid, { p_kids: 3 })).rejects.toThrow('zu_viele_kinder');
});

test('Kinder: Grenze senken, die alte Buchung bleibt änderbar', async ({ db }) => {
  const anna = await db.mitglied('Anna', { kids: 2 }), eid = await db.termin();
  await db.bus(anna, eid, { p_kids: 2 });
  await db.als(anna, 'update public.profiles set kids_u16 = 1 where id = auth.uid()');
  expect(await db.bus(anna, eid, { p_kids: 2, p_hin: 1 })).toBe('change');
  expect(await db.bus(anna, eid, { p_kids: 1 })).toBe('change');
  await expect(db.bus(anna, eid, { p_kids: 2 })).rejects.toThrow('zu_viele_kinder');
});

test('Kinder: ohne Angabe im Profil nur ohne Kinder, Wert nur 0 bis 8 und nur die eigene Zeile', async ({ db }) => {
  const anna = await db.mitglied('Anna', { kids: null }), ben = await db.mitglied('Ben'), eid = await db.termin();
  await expect(db.bus(anna, eid, { p_kids: 1 })).rejects.toThrow('zu_viele_kinder');
  expect(await db.bus(anna, eid)).toBe('bus');
  await expect(db.als(anna, 'update public.profiles set kids_u16 = 9 where id = auth.uid()')).rejects.toThrow();
  await db.als(anna, 'update public.profiles set kids_u16 = 5 where id = $1', [ben]);
  expect(await db.wert('select kids_u16 from public.profiles where id = $1', [ben])).toBe(4);
});

test('Kinder: Angabe bei der Registrierung', async ({ db }) => {
  const nina = await db.mitglied('Nina', { status: 'offen', kids: null });
  await db.c.query(`update public.profiles set name = '' where id = $1`, [nina]);
  await db.rpc(nina, 'complete_registration', { p_name: 'Nina Neu', p_grp: 'haes', p_kids: 3 });
  expect(await db.wert('select kids_u16 from public.profiles where id = $1', [nina])).toBe(3);
});

const STEGEN = [{ name: 'Parkplatz Stegen', min: -20 }];

test('Haltestellen: zusätzliche Haltestelle für Hin- und Rückfahrt buchbar, E-Mail nennt sie', async ({ db }) => {
  const anna = await db.mitglied('Anna'), eid = await db.termin({ stops: JSON.stringify(STEGEN) });
  expect(await db.bus(anna, eid, { p_hin: 3, p_rueck: 4 })).toBe('bus');
  await expect(db.bus(anna, eid, { p_hin: 4 })).rejects.toThrow('haltestelle_unbekannt');
  await expect(db.bus(anna, eid, { p_rueck: 5 })).rejects.toThrow('haltestelle_unbekannt');
  await db.c.query(`select vault.create_secret('test-schluessel', 'brevo_api_key')`);
  await db.c.query(`update public.settings set value = 'absender@beispiel.test' where key = 'sender_email'`);
  const admin = await db.admin(), ben = await db.mitglied('Ben');
  await db.c.query('update public.events set seats = 1 where id = $1', [eid]);
  await db.bus(ben, eid, { p_hin: 3, p_rueck: null });
  await db.c.query('update public.events set seats = 2 where id = $1', [eid]);
  await db.rpc(admin, 'admin_set_signup', { eid, uid: ben, mode: 'bus', p_hin: 3, p_rueck: null });
  const html = await db.wert(`select convert_from(body, 'utf8')::jsonb->>'htmlContent' from net.http_request_queue order by id desc limit 1`);
  expect(html).toContain('Einstieg: Parkplatz Stegen');
  expect(html).toContain('Ohne Rückfahrt');
});

test('Haltestellen: mit Buchung nicht ausblendbar, danach schon; ausgeblendet nicht wählbar', async ({ db }) => {
  const admin = await db.admin(), anna = await db.mitglied('Anna'), ben = await db.mitglied('Ben');
  const eid = await db.termin({ stops: JSON.stringify(STEGEN) });
  await db.bus(anna, eid, { p_hin: 3 });
  const aus = JSON.stringify([{ ...STEGEN[0], off: true }]);
  await expect(db.als(admin, 'update public.events set stops = $2 where id = $1', [eid, aus])).rejects.toThrow('haltestelle_belegt');
  await expect(db.als(admin, `update public.events set stops = '[]' where id = $1`, [eid])).rejects.toThrow('haltestelle_belegt');
  await db.rpc(anna, 'withdraw', { eid });
  await db.als(admin, 'update public.events set stops = $2 where id = $1', [eid, aus]);
  await expect(db.bus(ben, eid, { p_hin: 3 })).rejects.toThrow('haltestelle_unbekannt');
});
