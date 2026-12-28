// schema.sql muss auf einer leeren Datenbank, mehrfach hintereinander und
// auf jeder früheren Fassung laufen, ohne dass Daten verloren gehen.
import { execFileSync } from 'node:child_process';
import { Db, REPO, expect, inTagen, lies, test, verbinde } from '../hilfe/db.mjs';

const SCHEMA = lies('supabase/schema.sql');
const git = (...a) => execFileSync('git', a, { cwd: REPO, encoding: 'utf8', maxBuffer: 1e8 });

let c;
test.beforeAll(async () => { c = await verbinde(); });
test.afterAll(async () => { await c.end(); });

async function allesEntfernen() {
  await c.query(`delete from auth.users;
    drop trigger if exists on_auth_user_created on auth.users;
    do $$ declare r record; begin
      for r in select tablename from pg_tables where schemaname = 'public' loop
        execute format('drop table public.%I cascade', r.tablename); end loop;
      for r in select oid::regprocedure f from pg_proc where pronamespace = 'public'::regnamespace loop
        execute format('drop function if exists %s cascade', r.f); end loop;
    end $$;`);
}

const TABELLEN = ['profiles', 'events', 'signups', 'settings'];
async function inhalt(tabellen, spalten = {}) {
  const alles = {};
  for (const t of tabellen) alles[t] = (await c.query(`select ${spalten[t] || '*'} from public.${t} order by 1, 2`)).rows;
  return alles;
}
async function beispieldaten() {
  const db = new Db(c);
  const admin = await db.admin(), anna = await db.mitglied('Anna'), ben = await db.mitglied('Ben');
  const eid = await db.termin({ seats: 1 });
  await c.query(`insert into public.signups (event_id, user_id, status, kids, hin, rueck, why) values
    ($1, $2, 'an', 0, 1, 2, ''), ($1, $3, 'warte', 0, 0, null, ''), ($1, $4, 'ab', 0, null, null, 'krank')`, [eid, anna, ben, admin]);
  await c.query(`update public.settings set value = 'absender@beispiel.test' where key = 'sender_email'`);
}
const spaltenVon = async t => (await c.query(`select string_agg(quote_ident(column_name), ', ' order by ordinal_position) s
  from information_schema.columns where table_schema = 'public' and table_name = $1`, [t])).rows[0].s;

test('läuft auf einer leeren Datenbank', async () => {
  await allesEntfernen();
  await c.query(SCHEMA);
  expect((await c.query('select count(*)::int n from public.events')).rows[0].n).toBe(0);
});

test('läuft ein zweites Mal, ohne Daten zu ändern', async () => {
  await allesEntfernen();
  await c.query(SCHEMA);
  await beispieldaten();
  await c.query(`insert into public.member_list (email, first_name) values ('neu@beispiel.test', 'Neu')`);
  await c.query(`insert into public.cancellations (event_id, user_id) select event_id, user_id from public.signups where status = 'ab'`);
  const alle = [...TABELLEN, 'member_list', 'cancellations'];
  const vorher = await inhalt(alle);
  await c.query(SCHEMA);
  expect(await inhalt(alle)).toEqual(vorher);
  expect((await c.query(`select count(*)::int n from cron.job where jobname = 'angebote-ablaufen'`)).rows[0].n).toBe(1);
});

// Die echte Datenbank kann auf einer älteren Fassung stehen
test('aktualisiert frühere Fassungen, ohne Daten zu verlieren', async () => {
  const fassungen = git('log', '-n', '8', '--format=%h', '--', 'supabase/schema.sql').trim().split('\n').filter(Boolean);
  expect(fassungen.length, 'Git-Verlauf fehlt (im Ablauf fetch-depth: 0 setzen)').toBeGreaterThan(1);
  for (const f of fassungen) {
    await test.step('von Fassung ' + f, async () => {
      await allesEntfernen();
      await c.query(git('show', f + ':supabase/schema.sql'));
      await beispieldaten();
      const spalten = {};
      for (const t of TABELLEN) spalten[t] = await spaltenVon(t);
      const vorher = await inhalt(TABELLEN, spalten);
      await c.query(SCHEMA);
      const nachher = await inhalt(TABELLEN, spalten);
      // Neue Einstellungen dürfen dazukommen, bestehende bleiben unverändert
      const alteKeys = new Set(vorher.settings.map(r => r.key));
      nachher.settings = nachher.settings.filter(r => alteKeys.has(r.key));
      expect(nachher).toEqual(vorher);
    });
  }
});

test('termine-2027.sql lässt sich einspielen', async () => {
  const sql = lies('supabase/termine-2027.sql');
  const erwartet = sql.match(/^\s*\('\d{4}-/gm).length;
  await c.query('begin');
  await c.query('delete from public.events');
  await c.query(sql);
  const { rows: [r] } = await c.query(`select count(*)::int alle, count(*) filter (where bus and seats < 1)::int bus_ohne_plaetze from public.events`);
  await c.query('rollback');
  expect(r).toEqual({ alle: erwartet, bus_ohne_plaetze: 0 });
});

// Muss als Letztes laufen: danach steht die aktuelle Fassung für die übrigen Tests bereit
test('aktuelle Fassung für die weiteren Tests bereitstellen', async () => {
  await allesEntfernen();
  await c.query(SCHEMA);
  await c.query("notify pgrst, 'reload schema'");
  const db = new Db(c), id = await db.mitglied('Probe');
  await db.termin({ date: inTagen(5) });
  expect(await db.wert('select count(*)::int from public.profiles where id = $1', [id])).toBe(1);
  await c.query('delete from auth.users; delete from public.events');
});
