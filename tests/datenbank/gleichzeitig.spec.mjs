// Viele Mitglieder buchen im selben Moment, über die gleiche Schnittstelle wie die App.
import { expect, test, verbinde } from '../hilfe/db.mjs';

const buche = (c, eid, mehr = {}) => c.rpc('book', { eid: Number(eid), mode: 'bus', p_hin: 0, p_rueck: 0, ...mehr });

test('12 gleichzeitige Buchungen auf 5 Plätze: genau 5 fahren mit', async ({ echt }) => {
  test.setTimeout(60_000);
  const eid = await echt.termin({ seats: 5 });
  const leute = [];
  for (let i = 0; i < 12; i++) leute.push(await echt.verbindung(await echt.konto('Person ' + i)));
  const antworten = await Promise.all(leute.map(c => buche(c, eid)));
  expect(antworten.map(a => a.error)).toEqual(Array(12).fill(null));
  expect(antworten.filter(a => a.data === 'bus')).toHaveLength(5);
  expect(antworten.filter(a => a.data === 'warte')).toHaveLength(7);
  expect(await echt.belegt(eid)).toBe(5);

  // Alle Mitfahrenden melden sich gleichzeitig ab: genau 5 bekommen ein Angebot, der Reihe nach
  const reihe = await echt.zeilen(`select user_id from public.signups where event_id = $1 and status = 'warte' order by created_at`, [eid]);
  await Promise.all(leute.filter((_, i) => antworten[i].data === 'bus').map(c => c.rpc('withdraw', { eid: Number(eid) })));
  const angebote = await echt.zeilen(`select user_id from public.signups where event_id = $1 and status = 'angebot' order by created_at`, [eid]);
  expect(angebote).toEqual(reihe.slice(0, 5));
  expect(await echt.belegt(eid)).toBe(5);
});

test('Konto wird gelöscht, während jemand bucht: kein Platz doppelt vergeben', async ({ echt }) => {
  // 3 Plätze: Anna fährt mit einem Kind (2), Ben wartet mit zwei Kindern (3). Cem bucht den letzten Platz,
  // während Annas Konto gelöscht wird.
  const eid = await echt.termin({ seats: 3 });
  const [admin, anna, ben, cem] = [await echt.admin(), await echt.mitglied('Anna'), await echt.mitglied('Ben'), await echt.mitglied('Cem')];
  await echt.c.query(`insert into public.signups (event_id, user_id, status, kids, hin) values ($1, $2, 'an', 1, 0), ($1, $3, 'warte', 2, 0)`, [eid, anna, ben]);
  const [c1, c2] = [await verbinde(), await verbinde()];
  const melde = (c, uid) => c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: uid, role: 'authenticated' })]);
  try {
    await c1.query('begin'); await melde(c1, cem);
    await c1.query(`select public.book($1, 'bus', 0, 0)`, [eid]);
    await c2.query('begin'); await melde(c2, admin);
    const loeschen = c2.query('select public.delete_member($1)', [anna]).then(() => c2.query('commit'));
    await new Promise(r => setTimeout(r, 500));
    await c1.query('commit');
    await loeschen;
  } finally { await c1.end(); await c2.end(); }
  expect(await echt.belegt(eid)).toBeLessThanOrEqual(3);
});
