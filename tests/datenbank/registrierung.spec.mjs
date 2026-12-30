import { randomUUID } from 'node:crypto';
import { expect, test } from '../hilfe/db.mjs';

const registriere = async (db, email, name) => {
  const id = randomUUID();
  await db.c.query('insert into auth.users (id, email) values ($1, $2)', [id, email]);
  if (name) await db.rpc(id, 'complete_registration', { p_name: name, p_grp: 'guggi' });
  return id;
};
const profil = (db, id) => db.zeilen('select * from public.profiles where id = $1', [id]).then(z => z[0]);

test('das allererste Konto wird Admin, das zweite nicht', async ({ db }) => {
  const a = await registriere(db, 'erste@beispiel.test'), b = await registriere(db, 'zweite@beispiel.test');
  expect(await profil(db, a)).toMatchObject({ status: 'aktiv', role: 'verantwortlich', approver: true });
  expect(await profil(db, b)).toMatchObject({ status: 'offen', role: 'mitglied', approver: false });
});

test('ohne Freischaltung ist nichts sichtbar und nichts buchbar', async ({ db }) => {
  await db.admin();
  const eid = await db.termin(), neu = await registriere(db, 'neu@beispiel.test', 'Neu Hier');
  expect(await profil(db, neu)).toMatchObject({ status: 'offen', name: 'Neu Hier', grp: 'guggi' });
  expect((await profil(db, neu)).consent_at).not.toBeNull();
  expect((await db.als(neu, 'select * from public.events')).rows).toEqual([]);
  expect((await db.als(neu, 'select * from public.event_stats()')).rows).toEqual([]);
  await expect(db.bus(neu, eid)).rejects.toThrow('nicht_freigeschaltet');
  for (const f of ['withdraw', 'drop_extra']) await expect(db.rpc(neu, f, { eid })).rejects.toThrow('nicht_freigeschaltet');
});

test('Admin schaltet frei, danach klappt die Buchung', async ({ db }) => {
  const admin = await db.admin(), eid = await db.termin(), neu = await registriere(db, 'neu@beispiel.test', 'Neu Hier');
  await db.rpc(admin, 'approve_member', { uid: neu });
  expect(await profil(db, neu)).toMatchObject({ status: 'aktiv', role: 'mitglied' });
  expect(await db.bus(neu, eid)).toBe('bus');
});

test('abgelehnte Registrierung wird samt Konto gelöscht', async ({ db }) => {
  const admin = await db.admin(), neu = await registriere(db, 'neu@beispiel.test', 'Neu Hier');
  await db.rpc(admin, 'reject_member', { uid: neu });
  expect(await db.wert('select count(*)::int from auth.users where id = $1', [neu])).toBe(0);
});

test('ein aktives Mitglied lässt sich nicht über "Ablehnen" löschen', async ({ db }) => {
  const admin = await db.admin(), anna = await db.mitglied('Anna');
  await expect(db.rpc(admin, 'reject_member', { uid: anna })).rejects.toThrow('nicht_gefunden');
});

test('freischalten und ablehnen dürfen Manager und Admins, als Manager freischalten nur der Admin', async ({ db }) => {
  const admin = await db.admin();
  const chef = await db.verantwortlich(), vor = await db.mitglied('Vera', { role: 'vorstand' }), anna = await db.mitglied('Anna'), neu = await registriere(db, 'neu@beispiel.test', 'Neu Hier');
  await expect(db.rpc(chef, 'approve_member', { uid: neu, p_role: 'verantwortlich' })).rejects.toThrow('keine_berechtigung');
  await db.rpc(chef, 'approve_member', { uid: neu, p_role: 'vorstand' });
  expect(await db.wert('select status || \'/\' || role from public.profiles where id = $1', [neu])).toBe('aktiv/vorstand');
  const zwei = await registriere(db, 'zwei@beispiel.test', 'Zwei Hier');
  await db.rpc(chef, 'reject_member', { uid: zwei });
  const drei = await registriere(db, 'drei@beispiel.test', 'Drei Hier');
  await db.rpc(admin, 'approve_member', { uid: drei, p_role: 'verantwortlich' });
  const vier = await registriere(db, 'vier@beispiel.test', 'Vier Hier');
  for (const wer of [vor, anna, vier]) {
    await expect(db.rpc(wer, 'approve_member', { uid: vier })).rejects.toThrow('keine_berechtigung');
    await expect(db.rpc(wer, 'reject_member', { uid: vier })).rejects.toThrow('keine_berechtigung');
  }
});

test('Mitglieder und offene Registrierungen schalten nicht frei', async ({ db }) => {
  await db.admin();
  const anna = await db.mitglied('Anna'), neu = await registriere(db, 'neu@beispiel.test', 'Neu Hier');
  for (const wer of [anna, neu]) {
    await expect(db.rpc(wer, 'approve_member', { uid: neu })).rejects.toThrow('keine_berechtigung');
    await expect(db.rpc(wer, 'reject_member', { uid: neu })).rejects.toThrow('keine_berechtigung');
  }
});

test('Mitgliederliste: wer darauf steht, ist sofort freigeschaltet', async ({ db }) => {
  const admin = await db.admin();
  const wartet = await registriere(db, 'wartet@beispiel.test', 'Wartet Schon');
  const zeilen = [
    { email: ' Wartet@Beispiel.test ', first_name: 'Wartet', last_name: 'Schon' },
    { email: 'anna@beispiel.test', first_name: 'Anna' }, { email: 'anna@beispiel.test', first_name: 'Anna' },
    { email: 'keine-adresse' },
  ];
  const r = await db.rpc(admin, 'member_list_import', { p_rows: JSON.stringify(zeilen) });
  expect(r).toEqual({ imported: 2, total: 2, approved: 1 });
  expect((await profil(db, wartet)).status).toBe('aktiv');
  expect((await profil(db, await registriere(db, 'Anna@beispiel.test', 'Anna Muster'))).status).toBe('aktiv');
  expect((await profil(db, await registriere(db, 'fremd@beispiel.test', 'Fremde Person'))).status).toBe('offen');
});

test('Mitgliederliste: ersetzen, hinzufügen und löschen', async ({ db }) => {
  const admin = await db.admin();
  const liste = (email, p_replace) => db.rpc(admin, 'member_list_import', { p_rows: JSON.stringify([{ email }]), p_replace });
  await liste('a@beispiel.test', true);
  expect((await liste('b@beispiel.test', false)).total).toBe(2);
  expect((await liste('c@beispiel.test', true)).total).toBe(1);
  expect(await db.rpc(admin, 'member_list_count')).toBe(1);
  await db.rpc(admin, 'member_list_clear');
  expect(await db.rpc(admin, 'member_list_count')).toBe(0);
});

test('eigenes Konto löschen: alles weg, der letzte Admin ist geschützt', async ({ db }) => {
  const admin = await db.admin(), anna = await db.mitglied('Anna'), eid = await db.termin();
  await db.bus(anna, eid);
  await db.rpc(anna, 'delete_me');
  expect(await db.wert('select count(*)::int from auth.users where id = $1', [anna])).toBe(0);
  expect(await db.belegt(eid)).toBe(0);
  await expect(db.rpc(admin, 'delete_me')).rejects.toThrow('letzter_admin');
  await db.admin('Admin2');
  await db.rpc(admin, 'delete_me');
});
