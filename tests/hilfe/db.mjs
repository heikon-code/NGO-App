// Zugriff auf die lokale Testdatenbank (supabase start). Nie auf die echte.
import { test as base, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { createClient } from '@supabase/supabase-js';

const TESTS = fileURLToPath(new URL('..', import.meta.url));
export const REPO = fileURLToPath(new URL('../..', import.meta.url));
export const lies = datei => readFileSync(REPO + datei, 'utf8');

let umgebung;
export function supabase() {
  if (umgebung) return umgebung;
  let s;
  try {
    s = JSON.parse(execFileSync('npx', ['supabase', 'status', '-o', 'json'], { cwd: TESTS, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
  } catch {
    throw new Error('Die Testdatenbank läuft nicht. Bitte zuerst im Ordner tests "npm run db:start" ausführen.');
  }
  // Sicherung: Diese Tests löschen Daten und dürfen nur gegen den eigenen Rechner laufen
  for (const url of [s.DB_URL, s.API_URL, s.MAILPIT_URL]) {
    if (!['127.0.0.1', 'localhost'].includes(new URL(url).hostname)) throw new Error('Keine lokale Testdatenbank, Abbruch: ' + new URL(url).hostname);
  }
  return (umgebung = s);
}

export async function verbinde() {
  const c = new pg.Client({ connectionString: supabase().DB_URL });
  await c.connect();
  return c;
}

export async function leeren(c) {
  await c.query(`delete from auth.users; delete from public.events; delete from public.member_list;
    update public.settings set value = '' where key = 'sender_email';`);
}

/** Datum relativ zu heute, damit die Tests in jedem Jahr funktionieren */
export function inTagen(n) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export class Db {
  constructor(c) { this.c = c; }

  async zeilen(sql, werte) { return (await this.c.query(sql, werte)).rows; }
  async wert(sql, werte) { const [z] = await this.zeilen(sql, werte); return z && Object.values(z)[0]; }

  /** Legt ein Konto samt Profil an und gibt die id zurück */
  async mitglied(name, { status = 'aktiv', role = 'mitglied', approver = false, notify = true, kids = 4 } = {}) {
    const id = randomUUID();
    await this.c.query('insert into auth.users (id, email) values ($1, $2)', [id, name.toLowerCase() + '@beispiel.test']);
    await this.c.query('update public.profiles set name = $2, status = $3, role = $4, approver = $5, notify_email = $6 where id = $1',
      [id, name, status, role, approver, notify]);
    await this.kinder(id, kids);
    return id;
  }
  /** Anzahl Kinder unter 16 setzen (ältere Fassungen der Datenbank kennen die Spalte noch nicht) */
  async kinder(id, kids) {
    const da = (await this.c.query(`select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'kids_u16'`)).rowCount;
    if (da) await this.c.query('update public.profiles set kids_u16 = $2 where id = $1', [id, kids]);
  }
  admin(name = 'Admin') { return this.mitglied(name, { role: 'verantwortlich', approver: true }); }
  verantwortlich(name = 'Verantwortlich') { return this.mitglied(name, { role: 'verantwortlich' }); }

  async termin(felder = {}) {
    const f = { date: inTagen(30), time: '14:11', title: 'Umzug', place: 'Testdorf', bus: true, hin: '11:00', rueck: '17:00', seats: 50, kids: true, ...felder };
    const k = Object.keys(f);
    return this.wert(`insert into public.events (${k.join(',')}) values (${k.map((_, i) => '$' + (i + 1)).join(',')}) returning id`, Object.values(f));
  }

  /** Führt SQL mit genau den Rechten aus, die die App für dieses Konto hat (null = nicht angemeldet) */
  async als(uid, sql, werte) {
    await this.c.query('savepoint als');
    try {
      await this.c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(uid ? { sub: uid, role: 'authenticated' } : { role: 'anon' })]);
      await this.c.query(`set local role ${uid ? 'authenticated' : 'anon'}`);
      const r = await this.c.query(sql, werte);
      await this.c.query('reset role');
      await this.c.query('release savepoint als');
      return r;
    } catch (e) {
      await this.c.query('rollback to savepoint als');
      throw e;
    }
  }
  async rpc(uid, name, args = {}) {
    const k = Object.keys(args);
    const r = await this.als(uid, `select public.${name}(${k.map((x, i) => `${x} => $${i + 1}`).join(', ')}) as r`, Object.values(args));
    return r.rows[0].r;
  }
  bus(uid, eid, mehr = {}) { return this.rpc(uid, 'book', { eid, mode: 'bus', p_hin: 0, p_rueck: 3, ...mehr }); }

  anmeldung(eid, uid) { return this.zeilen('select * from public.signups where event_id = $1 and user_id = $2', [eid, uid]).then(z => z[0]); }
  belegt(eid) { return this.wert('select public.seats_used($1)', [eid]); }
}

/**
 * db:    jeder Test läuft in einer Transaktion, die am Ende verworfen wird.
 * echt:  dauerhaft gespeicherte Daten für Tests mit mehreren Verbindungen oder mit der App.
 */
export const test = base.extend({
  db: async ({}, use) => {
    const c = await verbinde();
    await c.query('begin');
    await leeren(c);
    await use(new Db(c));
    await c.query('rollback');
    await c.end();
  },
  echt: async ({}, use) => {
    const c = await verbinde();
    await leeren(c);
    await use(new Echt(c));
    await leeren(c);
    await c.end();
  },
});
export { expect };

export const PASSWORT = 'Test-Passwort-2027';

export class Echt extends Db {
  /** Konto mit Passwort, wie es nach einer echten Registrierung aussieht */
  async konto(name, { status = 'aktiv', role = 'mitglied', approver = false, kids = 4 } = {}) {
    const s = supabase();
    const email = name.toLowerCase().replace(/\s+/g, '.') + '@beispiel.test';
    const dienst = createClient(s.API_URL, s.SECRET_KEY, { auth: { persistSession: false } });
    const { data, error } = await dienst.auth.admin.createUser({ email, password: PASSWORT, email_confirm: true });
    if (error) throw error;
    await this.c.query('update public.profiles set name = $2, status = $3, role = $4, approver = $5 where id = $1', [data.user.id, name, status, role, approver]);
    await this.kinder(data.user.id, kids);
    return { id: data.user.id, name, email };
  }
  /** Angemeldete Verbindung über die gleiche Schnittstelle wie die App */
  async verbindung(konto) {
    const s = supabase();
    const c = createClient(s.API_URL, s.PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const { error } = await c.auth.signInWithPassword({ email: konto.email, password: PASSWORT });
    if (error) throw error;
    return c;
  }
}
