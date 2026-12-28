import { expect, inTagen, test } from '../hilfe/db.mjs';

test('Buchung belegt Plätze, Kinder zählen mit', async ({ db }) => {
  const anna = await db.mitglied('Anna'), eid = await db.termin({ seats: 5 });
  expect(await db.bus(anna, eid, { p_kids: 2 })).toBe('bus');
  expect(await db.belegt(eid)).toBe(3);
  expect(await db.anmeldung(eid, anna)).toMatchObject({ status: 'an', kids: 2, hin: 0, rueck: 3 });
  expect(await db.bus(anna, eid, { p_kids: 1, p_rueck: null })).toBe('change');
  expect(await db.belegt(eid)).toBe(2);
  expect((await db.anmeldung(eid, anna)).rueck).toBeNull();
});

test('Kinder werden nur gezählt, wenn der Termin es erlaubt', async ({ db }) => {
  const anna = await db.mitglied('Anna'), eid = await db.termin({ kids: false });
  await db.bus(anna, eid, { p_kids: 3 });
  expect(await db.belegt(eid)).toBe(1);
});

test('eigene Anreise und Absage belegen keinen Platz', async ({ db }) => {
  const anna = await db.mitglied('Anna'), ben = await db.mitglied('Ben'), eid = await db.termin();
  expect(await db.rpc(anna, 'book', { eid, mode: 'ohne' })).toBe('ohne');
  expect(await db.rpc(ben, 'book', { eid, mode: 'nicht', p_why: 'krank' })).toBe('ab');
  expect(await db.belegt(eid)).toBe(0);
  expect((await db.anmeldung(eid, ben)).why).toBe('krank');
});

test('ungültige Buchungen werden abgelehnt', async ({ db }) => {
  const anna = await db.mitglied('Anna'), eid = await db.termin(), ohneBus = await db.termin({ bus: false, seats: 0 });
  await expect(db.bus(anna, ohneBus)).rejects.toThrow('kein_bus');
  await expect(db.bus(anna, eid, { p_hin: null })).rejects.toThrow('haltestelle_fehlt');
  await expect(db.rpc(anna, 'book', { eid, mode: 'quatsch' })).rejects.toThrow('unbekannter_modus');
  await expect(db.bus(anna, -1)).rejects.toThrow('termin_unbekannt');
});

test('mehr Kinder als freie Plätze geht nicht, die alte Buchung bleibt', async ({ db }) => {
  const anna = await db.mitglied('Anna'), eid = await db.termin({ seats: 2 });
  await db.bus(anna, eid);
  await expect(db.bus(anna, eid, { p_kids: 2 })).rejects.toThrow('zu_wenig_plaetze');
  expect(await db.anmeldung(eid, anna)).toMatchObject({ status: 'an', kids: 0 });
});

test('voller Bus: Warteliste, Angebot, Annahme', async ({ db }) => {
  const [anna, ben] = [await db.mitglied('Anna'), await db.mitglied('Ben')], eid = await db.termin({ seats: 1 });
  await db.bus(anna, eid);
  expect(await db.bus(ben, eid)).toBe('warte');
  expect(await db.belegt(eid)).toBe(1);
  await db.rpc(anna, 'withdraw', { eid });
  expect((await db.anmeldung(eid, ben)).status).toBe('angebot');
  expect(await db.belegt(eid), 'der angebotene Platz ist reserviert').toBe(1);
  expect(await db.bus(anna, eid), 'niemand kann ihn wegschnappen').toBe('warte');
  await db.rpc(ben, 'accept_offer', { eid });
  expect((await db.anmeldung(eid, ben)).status).toBe('an');
});

test('freigegebenes Angebot geht an die nächste Person', async ({ db }) => {
  const [anna, ben, cem] = [await db.mitglied('Anna'), await db.mitglied('Ben'), await db.mitglied('Cem')], eid = await db.termin({ seats: 1 });
  await db.bus(anna, eid);
  await db.bus(ben, eid);
  await db.c.query(`update public.signups set created_at = now() - interval '1 hour' where user_id = $1`, [ben]);
  await db.bus(cem, eid);
  await db.rpc(anna, 'book', { eid, mode: 'nicht' });
  expect((await db.anmeldung(eid, ben)).status).toBe('angebot');
  expect((await db.anmeldung(eid, cem)).status).toBe('warte');
  await db.rpc(ben, 'decline_offer', { eid });
  expect(await db.anmeldung(eid, ben)).toBeUndefined();
  expect((await db.anmeldung(eid, cem)).status).toBe('angebot');
});

test('Angebot verfällt nach 24 Stunden und geht weiter', async ({ db }) => {
  const [anna, ben, cem] = [await db.mitglied('Anna'), await db.mitglied('Ben'), await db.mitglied('Cem')], eid = await db.termin({ seats: 1 });
  await db.bus(anna, eid);
  await db.bus(ben, eid);
  await db.c.query(`update public.signups set created_at = now() - interval '1 hour' where user_id = $1`, [ben]);
  await db.bus(cem, eid);
  await db.rpc(anna, 'withdraw', { eid });
  const alter = h => db.c.query(`update public.signups set offer_at = now() - $2::interval where user_id = $1`, [ben, h + ' hours']);
  await alter(23);
  await db.c.query('select public.expire_offers()');
  expect((await db.anmeldung(eid, ben)).status, 'nach 23 Stunden noch gültig').toBe('angebot');
  await alter(25);
  await expect(db.rpc(ben, 'accept_offer', { eid })).rejects.toThrow('angebot_abgelaufen');
  await db.c.query('select public.expire_offers()');
  expect(await db.anmeldung(eid, ben)).toBeUndefined();
  expect((await db.anmeldung(eid, cem)).status).toBe('angebot');
});

test('erneutes Speichern kostet den Platz in der Warteliste nicht', async ({ db }) => {
  const [anna, ben] = [await db.mitglied('Anna'), await db.mitglied('Ben')], eid = await db.termin({ seats: 1 });
  await db.bus(anna, eid);
  await db.bus(ben, eid);
  await db.c.query(`update public.signups set created_at = now() - interval '1 hour' where user_id = $1`, [ben]);
  const vorher = (await db.anmeldung(eid, ben)).created_at;
  expect(await db.bus(ben, eid, { p_hin: 2 })).toBe('warte');
  expect(await db.anmeldung(eid, ben)).toMatchObject({ hin: 2, created_at: vorher });
});

test('mehr Plätze im Bus: Warteliste rückt sofort nach', async ({ db }) => {
  const chef = await db.verantwortlich(), [anna, ben] = [await db.mitglied('Anna'), await db.mitglied('Ben')], eid = await db.termin({ seats: 1 });
  await db.bus(anna, eid);
  await db.bus(ben, eid);
  await db.als(chef, 'update public.events set seats = 2 where id = $1', [eid]);
  expect((await db.anmeldung(eid, ben)).status).toBe('angebot');
});

test('gelöschtes Mitglied macht seinen Platz frei', async ({ db }) => {
  const chef = await db.verantwortlich(), [anna, ben] = [await db.mitglied('Anna'), await db.mitglied('Ben')], eid = await db.termin({ seats: 1 });
  await db.bus(anna, eid);
  await db.bus(ben, eid);
  await db.rpc(chef, 'delete_member', { uid: anna });
  expect((await db.anmeldung(eid, ben)).status).toBe('angebot');
});

test('Zahlen pro Termin stimmen', async ({ db }) => {
  const [a, b, c, d] = [await db.mitglied('A'), await db.mitglied('B'), await db.mitglied('C'), await db.mitglied('D')];
  const eid = await db.termin({ seats: 2 });
  await db.bus(a, eid, { p_kids: 1 });
  await db.rpc(b, 'book', { eid, mode: 'ohne', p_kids: 2 });
  await db.rpc(c, 'book', { eid, mode: 'nicht' });
  await db.bus(d, eid);
  const [z] = (await db.als(d, 'select * from public.event_stats()')).rows;
  expect(z).toMatchObject({ used: 2, an: 2, ab: 1, warte: 1, angebot: 0, kids: 3, bus: 1, members: 4, my_wait_pos: 1 });
});

test.describe('Abmeldeliste', () => {
  const eintraege = (db, eid) => db.wert('select count(*)::int from public.cancellations where event_id = $1', [eid]);

  test('nur wer angemeldet war, steht darin, und nur einmal', async ({ db }) => {
    const [anna, ben, cem] = [await db.mitglied('Anna'), await db.mitglied('Ben'), await db.mitglied('Cem')], eid = await db.termin();
    await db.bus(anna, eid);
    await db.rpc(anna, 'book', { eid, mode: 'nicht' });
    await db.rpc(anna, 'withdraw', { eid });
    await db.rpc(ben, 'book', { eid, mode: 'ohne' });
    await db.rpc(ben, 'withdraw', { eid });
    await db.rpc(cem, 'book', { eid, mode: 'nicht' });
    expect(await eintraege(db, eid)).toBe(2);
    await db.bus(anna, eid);
    expect(await eintraege(db, eid), 'nach erneuter Anmeldung verschwindet der Eintrag').toBe(1);
  });

  test('vergangene Termine und Saison-Aufräumen erzeugen keine Einträge', async ({ db }) => {
    const admin = await db.admin(), anna = await db.mitglied('Anna'), alt = await db.termin({ date: inTagen(-10) }), neu = await db.termin();
    await db.bus(anna, alt);
    await db.bus(anna, neu);
    expect(await db.rpc(admin, 'clear_season', { before: inTagen(-2) })).toBe(1);
    expect(await eintraege(db, alt)).toBe(0);
    expect(await db.anmeldung(neu, anna)).toBeTruthy();
  });
});
