// Verborgene Termine: nur Verantwortliche sehen sie, Mitglieder erst nach der Freigabe.
import { expect, test } from '../hilfe/db.mjs';

test('verborgener Termin: Mitglied sieht und bucht ihn nicht, Verantwortliche schon', async ({ db }) => {
  const anna = await db.mitglied('Anna'), chef = await db.verantwortlich();
  const offen = await db.termin({ title: 'Sichtbar' }), geheim = await db.termin({ title: 'Geheim', visible: false });
  const titel = async uid => (await db.als(uid, 'select title from public.events order by id')).rows.map(r => r.title);
  expect(await titel(anna)).toEqual(['Sichtbar']);
  expect(await titel(chef)).toEqual(['Sichtbar', 'Geheim']);
  await expect(db.bus(anna, geheim)).rejects.toThrow('termin_unbekannt');
  await expect(db.rpc(anna, 'withdraw', { eid: geheim })).rejects.toThrow('termin_unbekannt');
  const stats = async uid => (await db.als(uid, 'select event_id from public.event_stats()')).rows.map(r => Number(r.event_id)).sort();
  expect(await stats(anna)).toEqual([Number(offen)]);
  expect((await stats(chef)).length).toBe(2);
  // Mitglied kann den Termin nicht selbst freigeben
  await db.als(anna, 'update public.events set visible = true where id = $1', [geheim]);
  expect(await db.wert('select visible from public.events where id = $1', [geheim])).toBe(false);
  // nach der Freigabe geht alles normal
  await db.als(chef, 'update public.events set visible = true where id = $1', [geheim]);
  expect(await db.bus(anna, geheim)).toBe('bus');
});

test('vorhandene und neue Termine sind ohne Angabe sichtbar', async ({ db }) => {
  const eid = await db.termin();
  expect(await db.wert('select visible from public.events where id = $1', [eid])).toBe(true);
});
