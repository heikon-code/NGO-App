-- ============================================================
-- Vereins-App Narrengilde Oberried: Datenbank (Supabase)
-- Einmal komplett im Supabase SQL Editor ausführen.
-- Das Skript kann gefahrlos erneut ausgeführt werden: Es legt nur an,
-- was fehlt, und ersetzt Funktionen und Regeln durch die aktuelle Fassung.
-- ============================================================

create extension if not exists pg_net;
create extension if not exists pg_cron;

-- ------------------------------------------------------------
-- Tabellen
-- ------------------------------------------------------------

-- Einstellungen (nur für Funktionen lesbar, nicht für die App)
create table if not exists public.settings (
  key   text primary key,
  value text not null default ''
);
insert into public.settings (key, value) values
  ('app_url',      'https://heikon-code.github.io/NGO-App/'),
  ('sender_email', ''),
  ('sender_name',  'Narrengilde Oberried'),
  -- Feste Haltestellen, gleiche Reihenfolge wie in js/config.js (für E-Mail-Texte und die Prüfung der Auswahl)
  -- Was der Vorstand zusätzlich zum Ansehen darf (stellt ein Admin in der App ein)
  ('vorstand_rechte', '{"termine":false,"teilnehmer":false}'),
  ('haltestellen', '{"hin":["Grundschule, Oberried","Weilersbacher Weg, Oberried","Sonne, Kirchzarten"],"rueck":["Kreisverkehr, Zarten","Grundschule, Kirchzarten","Weilersbacher Weg, Oberried","Grundschule, Oberried"]}')
on conflict (key) do nothing;

-- Profile der Mitglieder (eines pro Konto)
create table if not exists public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  email        text not null,
  name         text not null default '',
  grp          text not null default 'haes' check (grp in ('haes','guggi','beides','passiv')),
  role         text not null default 'mitglied' check (role in ('mitglied','verantwortlich','vorstand')),
  approver     boolean not null default false,  -- bekommt E-Mails zu Registrierungen und schaltet frei
  status       text not null default 'offen' check (status in ('offen','aktiv')),
  consent_at   timestamptz,                     -- Zustimmung zu den Datenschutzhinweisen
  notify_email boolean not null default true,
  created_at   timestamptz not null default now()
);
-- Anzahl eigener Kinder unter 16 (nur die Zahl). Obergrenze für Kinder bei der Busanmeldung. null = noch nicht angegeben
alter table public.profiles add column if not exists kids_u16 smallint check (kids_u16 between 0 and 8);

-- Termine
create table if not exists public.events (
  id         bigint generated always as identity primary key,
  date       date not null,
  time       time,
  title      text not null,
  place      text not null default '',
  haes       boolean not null default false,
  guggi      boolean not null default false,
  bus        boolean not null default false,
  hin        text not null default '',   -- Abfahrtszeiten, mehrere mit | getrennt, z. B. 10:15|11:00
  rueck      text not null default '',   -- Rückfahrtzeiten, gleiche Schreibweise
  seats      integer not null default 0 check (seats >= 0),
  maske      boolean not null default false,
  u18        text not null default '' check (u18 in ('','X','(X)','n.O.')),
  pflicht    boolean not null default false,
  kids       boolean not null default false,
  note       text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists events_date_idx on public.events (date);
-- Verborgene Termine sehen nur Verantwortliche, Mitglieder erst nach der Freigabe
alter table public.events add column if not exists visible boolean not null default true;

-- An- und Abmeldungen
--   an      = kommt (mit Bus, wenn hin gesetzt ist, sonst eigene Anreise)
--   ab      = kommt nicht
--   warte   = Warteliste für den Bus (Reihenfolge nach created_at)
--   angebot = früher: automatisch angebotener Platz (wird nicht mehr verwendet)
create table if not exists public.signups (
  event_id   bigint not null references public.events (id) on delete cascade,
  user_id    uuid   not null references public.profiles (id) on delete cascade,
  status     text   not null check (status in ('an','ab','warte','angebot')),
  kids       integer not null default 0 check (kids between 0 and 8),
  hin        smallint check (hin between 0 and 9),     -- Haltestelle Hinfahrt (0 = Haltestelle 1)
  rueck      smallint check (rueck between 0 and 9),   -- Haltestelle Rückfahrt, leer = fährt nicht zurück
  fahrt      smallint not null default 0 check (fahrt between 0 and 4),
  why        text not null default '',
  offer_at   timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

-- Zusätzliche Haltestellen pro Termin: [{"name":"Parkplatz Stegen","min":-20,"off":false}, ...]
-- min = Minuten relativ zur Abfahrtszeit, off = ausgeblendet. Nummer = Anzahl fester Haltestellen + Position (Hin- und Rückfahrt).
-- Einträge werden nie gelöscht, nur ausgeblendet, damit die Nummern bestehender Buchungen stimmen.
-- Warteliste für weitere Kinder: Die Buchung (kids) bleibt fest, extra Kinder warten zusätzlich.
-- extra_at = Zeitpunkt in der Warteschlange, extra_offer_at = früher: Platz angeboten (wird nicht mehr verwendet)
alter table public.signups add column if not exists extra smallint not null default 0 check (extra between 0 and 8);
alter table public.signups add column if not exists extra_at timestamptz;
alter table public.signups add column if not exists extra_offer_at timestamptz;

alter table public.events add column if not exists stops jsonb not null default '[]'::jsonb;
alter table public.events drop constraint if exists events_stops_check;
alter table public.events add constraint events_stops_check check (jsonb_typeof(stops) = 'array' and jsonb_array_length(stops) <= 8);
alter table public.signups drop constraint if exists signups_hin_check;
alter table public.signups add constraint signups_hin_check check (hin between 0 and 19);
alter table public.signups drop constraint if exists signups_rueck_check;
alter table public.signups add constraint signups_rueck_check check (rueck between 0 and 19);

-- Gäste ohne App-Konto, vom Admin für einen Termin eingetragen (nur Name, keine E-Mails)
create table if not exists public.guests (
  id         uuid primary key default gen_random_uuid(),
  event_id   bigint not null references public.events(id) on delete cascade,
  name       text not null check (length(trim(name)) between 2 and 80),
  status     text not null check (status in ('an','warte')),
  kids       integer not null default 0 check (kids between 0 and 8),
  hin        smallint check (hin between 0 and 19),
  rueck      smallint check (rueck between 0 and 19),
  fahrt      smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists guests_event on public.guests (event_id);
-- Aus einer Liste importierte Personen: E-Mail-Adresse, damit sie nach der Registrierung zum Konto wandern
alter table public.guests add column if not exists email text check (email is null or length(email) <= 200);

-- Abfahrtszeiten sind reiner Text ohne Sonderzeichen
update public.events set hin = regexp_replace(hin, '[<>&"'']', '', 'g'), rueck = regexp_replace(rueck, '[<>&"'']', '', 'g')
  where hin ~ '[<>&"'']' or rueck ~ '[<>&"'']';
alter table public.events drop constraint if exists events_zeiten_check;
alter table public.events add constraint events_zeiten_check check (hin !~ '[<>&"'']' and rueck !~ '[<>&"'']');

-- Zählt E-Mails pro Anlass und Tag, damit das Tageskontingent bei Brevo für alle reicht
create table if not exists public.mail_counts (
  key text primary key,
  day date not null,
  n   integer not null
);
create or replace function public.mail_ok(p_key text, p_max int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare cnt int;
begin
  delete from public.mail_counts where day < current_date;
  insert into public.mail_counts as c (key, day, n) values (p_key, current_date, 1)
    on conflict (key) do update set n = c.n + 1 returning n into cnt;
  return cnt <= p_max;
end;
$$;

-- Gibt es diese Fahrt (0 = erste)? Ohne Abfahrtszeit zählt eine
create or replace function public.fahrt_ok(p_hin text, f int) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(f, 0) between 0 and greatest(coalesce(array_length(string_to_array(p_hin, '|'), 1), 1), 1) - 1;
$$;

-- Name einer Haltestelle (kind 'hin' oder 'rueck'), null wenn unbekannt
create or replace function public.stop_name(p_stops jsonb, kind text, i int) returns text
language sql stable security definer set search_path = '' as $$
  with d as (select coalesce((value::jsonb) -> kind, '[]'::jsonb) l from public.settings where key = 'haltestellen')
  select case when i is null then null
    when i < jsonb_array_length(coalesce((select l from d), '[]'::jsonb)) then (select l from d) ->> i
    else p_stops -> (i - jsonb_array_length(coalesce((select l from d), '[]'::jsonb))) ->> 'name' end;
$$;

-- Ist die Haltestelle für neue Buchungen wählbar?
create or replace function public.stop_ok(p_stops jsonb, kind text, i int) returns boolean
language sql stable security definer set search_path = '' as $$
  with n as (select coalesce((select jsonb_array_length(coalesce((value::jsonb) -> kind, '[]'::jsonb)) from public.settings where key = 'haltestellen'), 0) n)
  select i >= 0 and (i < (select n from n)
    or (p_stops -> (i - (select n from n)) is not null and not coalesce((p_stops -> (i - (select n from n)) ->> 'off')::boolean, false)));
$$;
create index if not exists signups_user_idx on public.signups (user_id);

-- Wer angemeldet war und sich wieder abgemeldet hat (Liste für Admins).
-- Höchstens ein Eintrag pro Mitglied und Termin. Wer sich wieder anmeldet, dessen Eintrag verschwindet.
create table if not exists public.cancellations (
  event_id     bigint not null references public.events (id) on delete cascade,
  user_id      uuid   not null references public.profiles (id) on delete cascade,
  cancelled_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

-- Einstiegsliste am Tag der Fahrt: wer ist im Bus (Hin- oder Rückfahrt). Ein Eintrag = eingestiegen.
-- Gilt für Mitglieder (user_id) oder Personen ohne Konto (guest_id), mit Kindern.
create table if not exists public.checkins (
  event_id   bigint not null references public.events (id) on delete cascade,
  dir        text   not null check (dir in ('hin','rueck')),
  user_id    uuid references public.profiles (id) on delete cascade,
  guest_id   uuid references public.guests (id) on delete cascade,
  at         timestamptz not null default now(),
  check ((user_id is null) <> (guest_id is null))
);
create unique index if not exists checkins_eins on public.checkins (event_id, dir, coalesce(user_id, guest_id));

-- ------------------------------------------------------------
-- Hilfsfunktionen für die Zugriffsregeln
-- ------------------------------------------------------------
create or replace function public.me_active() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and status = 'aktiv');
$$;

-- Rolle Vorstand: sieht die Verwaltung, ändert dort aber nichts
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('mitglied','verantwortlich','vorstand'));

-- Darf die Verwaltung sehen (Verantwortliche und Vorstand), nur lesend
create or replace function public.me_view() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and status = 'aktiv' and role in ('verantwortlich','vorstand'));
$$;

-- Darf der Vorstand das? recht: 'termine' (Termine anlegen, bearbeiten, freigeben) oder 'teilnehmer' (Anmeldungen ändern, zuteilen, Gäste eintragen)
create or replace function public.vorstand_darf(recht text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and status = 'aktiv' and role = 'vorstand')
    and coalesce(((select value from public.settings where key = 'vorstand_rechte')::jsonb ->> recht)::boolean, false);
$$;

-- Einstellungen lesen: für alle Freigeschalteten
create or replace function public.vorstand_rechte() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when public.me_active() then coalesce((select value from public.settings where key = 'vorstand_rechte')::jsonb, '{}'::jsonb) end;
$$;

create or replace function public.me_resp() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and status = 'aktiv' and role = 'verantwortlich');
$$;

create or replace function public.me_approver() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and status = 'aktiv' and approver);
$$;

-- Wer die Hinweise zur Verwaltung per E-Mail bekommt (neue Registrierung, freier Busplatz):
-- die Manager. Gibt es keinen Manager, die Admins.
create or replace function public.verwalter_mails() returns setof text
language sql stable security definer set search_path = '' as $$
  select email from public.profiles where status = 'aktiv' and role = 'verantwortlich' and not approver
  union all
  select email from public.profiles where status = 'aktiv' and approver
    and not exists (select 1 from public.profiles where status = 'aktiv' and role = 'verantwortlich' and not approver);
$$;

-- ------------------------------------------------------------
-- E-Mail-Versand über Brevo (EU)
-- Der API-Schlüssel liegt verschlüsselt im Supabase Vault unter dem Namen
-- brevo_api_key. Fehlt er oder die Absenderadresse, wird keine E-Mail verschickt.
-- ------------------------------------------------------------
create or replace function public.html_esc(t text) returns text
language sql immutable set search_path = '' as $$
  select replace(replace(replace(replace(coalesce(t,''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;');
$$;

create or replace function public.send_mail(to_email text, subject text, body_html text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  k  text;
  se text := (select value from public.settings where key = 'sender_email');
  sn text := (select value from public.settings where key = 'sender_name');
  url text := (select value from public.settings where key = 'app_url');
begin
  select decrypted_secret into k from vault.decrypted_secrets where name = 'brevo_api_key' limit 1;
  if k is null or coalesce(se,'') = '' or coalesce(to_email,'') = '' then
    return;
  end if;
  perform net.http_post(
    url     := 'https://api.brevo.com/v3/smtp/email',
    headers := jsonb_build_object('api-key', k, 'content-type', 'application/json', 'accept', 'application/json'),
    body    := jsonb_build_object(
      'sender',      jsonb_build_object('email', se, 'name', sn),
      'to',          jsonb_build_array(jsonb_build_object('email', to_email)),
      'subject',     subject,
      'htmlContent', '<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#14231a">'
                     || body_html
                     || '<p style="margin-top:24px"><a href="' || public.html_esc(url) || '" style="background:#0b5e3d;color:#fff;padding:12px 18px;border-radius:10px;text-decoration:none">App öffnen</a></p>'
                     || '<p style="color:#667;font-size:13px;margin-top:24px">Narrengilde Oberried 1949 e.V.</p></div>'
    )
  );
end;
$$;

-- ------------------------------------------------------------
-- Neues Konto: Profil anlegen. Das allererste Konto wird automatisch
-- Admin (aktiv, verantwortlich, schaltet frei).
-- ------------------------------------------------------------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare first_user boolean;
begin
  select not exists (select 1 from public.profiles) into first_user;
  insert into public.profiles (id, email, status, role, approver)
  values (new.id, lower(new.email),
          case when first_user then 'aktiv' else 'offen' end,
          case when first_user then 'verantwortlich' else 'mitglied' end,
          first_user)
  on conflict (id) do nothing;
  return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ------------------------------------------------------------
-- Busplätze und Warteliste
-- ------------------------------------------------------------
create or replace function public.seats_used(eid bigint, skip uuid default null) returns integer
language sql stable security definer set search_path = '' as $$
  select (select coalesce(sum(1 + kids + case when extra_offer_at is not null then extra else 0 end), 0)::int from public.signups
    where event_id = eid
      and (skip is null or user_id <> skip)
      and ((status = 'an' and hin is not null) or status = 'angebot'))
  + (select coalesce(sum(1 + kids), 0)::int from public.guests where event_id = eid and status = 'an' and hin is not null);
$$;

-- Bietet frei gewordene Plätze der Reihe nach der Warteliste an
drop function if exists public.promote(bigint);
create or replace function public.promote(eid bigint, skip uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  e public.events%rowtype;
  w record;
  t text;
  fr int;
  n int;
begin
  select * into e from public.events where id = eid for update;  -- wie in book(): Plätze nie doppelt vergeben
  if not found or not e.bus then return; end if;
  -- Kein automatisches Nachrücken: Plätze teilt ein Admin zu. Admins bekommen eine E-Mail,
  -- wenn Plätze frei sind und jemand wartet.
  fr := e.seats - public.seats_used(eid);
  select count(*) into n from public.signups s
    where s.event_id = eid and (s.status = 'warte' or (s.status = 'an' and s.hin is not null and s.extra > 0));
  n := n + (select count(*) from public.guests g where g.event_id = eid and g.status = 'warte');
  if fr < 1 or n = 0 then return; end if;
  if not public.mail_ok('frei:' || eid, 5) then return; end if;  -- höchstens 5 Hinweise pro Termin und Tag
  t := public.html_esc(e.title) || ', ' || to_char(e.date, 'DD.MM.YYYY');
  for w in select m as email from public.verwalter_mails() m loop
    perform public.send_mail(w.email, 'Freier Busplatz: ' || e.title,
      '<h2>Im Bus ist Platz frei geworden</h2><p><b>' || t || '</b>: ' || case when fr = 1 then '1 Platz ist' else fr || ' Plätze sind' end
      || ' frei, ' || n || case when n = 1 then ' Eintrag wartet' else ' Einträge warten' end || ' auf der Warteliste.</p>'
      || '<p>Zuteilen in der App unter Verwaltung, Termin, Reiter Warteliste.</p>');
  end loop;
end;
$$;

-- Bestätigung per E-Mail nach einer Busbuchung
-- Keine E-Mails mehr bei Buchung oder Warteliste, nur beim Nachrücken (siehe admin_set_signup)
drop function if exists public.mail_booking(bigint, uuid, text);

-- Zu- oder Absage speichern. mode: 'bus' | 'ohne' | 'nicht'
-- Rückgabe: 'bus' | 'change' | 'warte' | 'warte_kind' | 'ohne' | 'ab'
-- p_extra_wait: Bus voll, aber Buchung besteht: weitere Kinder auf die Warteliste setzen, Buchung bleibt
drop function if exists public.book(bigint, text, int, int, int, int, text);
create or replace function public.book(
  eid bigint, mode text, p_hin int default null, p_rueck int default null,
  p_fahrt int default 0, p_kids int default 0, p_why text default '', p_extra_wait boolean default false
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  e   public.events%rowtype;
  old public.signups%rowtype;
  had_old boolean;
  kids int;
  add_kids int;
  others_wait boolean;
  need int;
  fr int;
  holds_old boolean;
  result text;
begin
  if not public.me_active() then raise exception 'nicht_freigeschaltet'; end if;
  select * into e from public.events where id = eid for update;  -- sperrt den Termin, damit Plätze nicht doppelt vergeben werden
  if not found or not (e.visible or public.me_view()) then raise exception 'termin_unbekannt'; end if;
  select * into old from public.signups where event_id = eid and user_id = uid;
  had_old := found;
  if e.date < (now() at time zone 'Europe/Berlin')::date then raise exception 'termin_vorbei'; end if;
  kids := case when e.kids then greatest(0, least(8, coalesce(p_kids, 0))) else 0 end;
  -- Nicht mehr Kinder als im Profil angegeben; eine ältere Buchung mit mehr Kindern darf bleiben
  if kids > coalesce((select kids_u16 from public.profiles where id = uid), 0)
     and not (had_old and kids <= old.kids) then
    raise exception 'zu_viele_kinder';
  end if;

  if mode = 'nicht' then
    insert into public.signups (event_id, user_id, status, kids, hin, rueck, fahrt, why)
      values (eid, uid, 'ab', 0, null, null, 0, left(coalesce(p_why,''), 200))
      on conflict (event_id, user_id) do update set status = 'ab', kids = 0, hin = null, rueck = null, fahrt = 0,
        why = excluded.why, offer_at = null, extra = 0, extra_at = null, extra_offer_at = null, updated_at = now();
    result := 'ab';
  elsif mode = 'ohne' then
    insert into public.signups (event_id, user_id, status, kids)
      values (eid, uid, 'an', kids)
      on conflict (event_id, user_id) do update set status = 'an', kids = excluded.kids, hin = null, rueck = null,
        fahrt = 0, why = '', offer_at = null, extra = 0, extra_at = null, extra_offer_at = null, updated_at = now();
    result := 'ohne';
  elsif mode = 'bus' then
    if not e.bus then raise exception 'kein_bus'; end if;
    if p_hin is null then raise exception 'haltestelle_fehlt'; end if;
    if not (public.stop_ok(e.stops, 'hin', p_hin) or (had_old and old.hin = p_hin))
       or (p_rueck is not null and not (public.stop_ok(e.stops, 'rueck', p_rueck) or (had_old and old.rueck = p_rueck))) then
      raise exception 'haltestelle_unbekannt';
    end if;
    if not public.fahrt_ok(e.hin, p_fahrt) then raise exception 'fahrt_unbekannt'; end if;
    need := 1 + kids;
    fr := e.seats - public.seats_used(eid, uid);
    -- Wartet schon jemand, kommen neue Buchungen hinten an (Plätze teilt der Admin zu)
    others_wait := exists (select 1 from public.signups s where s.event_id = eid and s.user_id <> uid
      and (s.status = 'warte' or (s.status = 'an' and s.hin is not null and s.extra > 0)))
      or exists (select 1 from public.guests g where g.event_id = eid and g.status = 'warte');
    holds_old := had_old and ((old.status = 'an' and old.hin is not null) or old.status = 'angebot');
    if not holds_old and (fr < 1 or others_wait) then
      -- Bus voll: auf die Warteliste (bestehender Wartelistenplatz bleibt erhalten)
      insert into public.signups (event_id, user_id, status, kids, hin, rueck, fahrt, created_at)
        values (eid, uid, 'warte', kids, p_hin, p_rueck, coalesce(p_fahrt,0), now())
        on conflict (event_id, user_id) do update set status = 'warte', kids = excluded.kids, hin = excluded.hin,
          rueck = excluded.rueck, fahrt = excluded.fahrt, why = '', offer_at = null, extra = 0, extra_at = null, extra_offer_at = null, updated_at = now(),
          created_at = case when public.signups.status = 'warte' then public.signups.created_at else now() end;
      result := 'warte';
    else
      if (need > fr or (others_wait and kids > old.kids)) and coalesce(p_extra_wait, false) and had_old and old.status = 'an'
         and old.hin is not null and kids > old.kids and 1 + old.kids <= fr then
        -- Buchung bleibt mit den bisherigen Kindern, die weiteren Kinder warten hinten in der Schlange
        add_kids := kids - old.kids;
        update public.signups set hin = p_hin, rueck = p_rueck, fahrt = coalesce(p_fahrt,0), why = '',
          extra = add_kids,
          extra_at = case when old.extra > 0 then old.extra_at else now() end,
          extra_offer_at = case when old.extra_offer_at is not null and old.extra = add_kids then old.extra_offer_at else null end,
          updated_at = now()
        where event_id = eid and user_id = uid;
        result := 'warte_kind';
      else
        if need > fr then raise exception 'zu_wenig_plaetze'; end if;
        if others_wait and holds_old and kids > old.kids then raise exception 'warteliste_zuerst'; end if;
        insert into public.signups (event_id, user_id, status, kids, hin, rueck, fahrt)
          values (eid, uid, 'an', kids, p_hin, p_rueck, coalesce(p_fahrt,0))
          on conflict (event_id, user_id) do update set status = 'an', kids = excluded.kids, hin = excluded.hin,
            rueck = excluded.rueck, fahrt = excluded.fahrt, why = '', offer_at = null,
            extra = 0, extra_at = null, extra_offer_at = null, updated_at = now();
        result := case when had_old and old.status = 'an' and old.hin is not null then 'change' else 'bus' end;
      end if;
    end if;
  else
    raise exception 'unbekannter_modus';
  end if;

  perform public.promote(eid);
  return result;
end;
$$;

-- Antwort zurücknehmen oder vom Bus / von der Warteliste abmelden
create or replace function public.withdraw(eid bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.me_active() then raise exception 'nicht_freigeschaltet'; end if;
  perform 1 from public.events where id = eid for update;
  if not exists (select 1 from public.events where id = eid and (visible or public.me_view())) then raise exception 'termin_unbekannt'; end if;
  if exists (select 1 from public.events where id = eid and date < (now() at time zone 'Europe/Berlin')::date) then raise exception 'termin_vorbei'; end if;
  delete from public.signups where event_id = eid and user_id = auth.uid();
  perform public.promote(eid);
end;
$$;



-- Hält fest, wann jemand eine Zusage zurückgenommen hat (Absage oder Antwort gelöscht)
create or replace function public.track_cancellation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op <> 'DELETE' and new.status <> 'ab' then
    delete from public.cancellations where event_id = new.event_id and user_id = new.user_id;
  elsif tg_op <> 'INSERT' and old.status = 'an' then
    -- Nicht zählen: gelöschte Termine oder Konten und das Aufräumen vergangener Termine
    if exists (select 1 from public.events where id = old.event_id
               and date >= (now() at time zone 'Europe/Berlin')::date)
       and exists (select 1 from public.profiles where id = old.user_id) then
      insert into public.cancellations (event_id, user_id) values (old.event_id, old.user_id)
        on conflict (event_id, user_id) do update set cancelled_at = now();
    end if;
  end if;
  return null;
end;
$$;
drop trigger if exists signups_track_cancellation on public.signups;
create trigger signups_track_cancellation after insert or update or delete on public.signups
  for each row execute function public.track_cancellation();

-- Einstiegsliste aufräumen: Wer nicht mehr im Bus angemeldet ist (Absage, Warteliste, privat),
-- verliert seine Haken, ohne Rückfahrt auch den der Rückfahrt.
create or replace function public.checkins_cleanup() returns trigger
language plpgsql security definer set search_path = '' as $$
declare pid uuid := (to_jsonb(old) ->> case when tg_table_name = 'guests' then 'id' else 'user_id' end)::uuid;
begin
  if tg_op = 'DELETE' or new.status <> 'an' or new.hin is null then
    delete from public.checkins where event_id = old.event_id and coalesce(user_id, guest_id) = pid;
  elsif new.rueck is null then
    delete from public.checkins where event_id = old.event_id and dir = 'rueck' and coalesce(user_id, guest_id) = pid;
  end if;
  return null;
end;
$$;
drop trigger if exists signups_checkins_cleanup on public.signups;
create trigger signups_checkins_cleanup after update or delete on public.signups
  for each row execute function public.checkins_cleanup();
drop trigger if exists guests_checkins_cleanup on public.guests;
create trigger guests_checkins_cleanup after update on public.guests
  for each row execute function public.checkins_cleanup();


-- Anmeldungen aus einer Liste übernehmen (CSV in der App). Keine E-Mails, keine Doppelten:
-- Mitglied mit Konto wird überschrieben, Person ohne Konto anhand E-Mail oder Name wiedergefunden.
-- p_rows: [{"eid":1,"uid":null,"name":"Max Muster","email":"max@x.de","mode":"bus|ohne|warte","kids":0,"hin":0,"rueck":3,"fahrt":0}, ...]
create or replace function public.import_signups(p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r jsonb;
  e public.events%rowtype;
  u uuid;
  m text;
  k int;
  h int;
  rk int;
  f int;
  em text;
  nm text;
  st text;
  g uuid;
  n_mem int := 0;
  n_gast int := 0;
  n_ab int := 0;
  old_st text;
begin
  if not (public.me_resp() or public.vorstand_darf('teilnehmer')) then raise exception 'keine_berechtigung'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 3000 then raise exception 'zu_viele_zeilen'; end if;
  -- Termine immer in derselben Reihenfolge sperren (keine gegenseitige Blockade mit anderen Vorgängen)
  for r in select x.v from jsonb_array_elements(p_rows) with ordinality as x(v, n) order by (x.v->>'eid')::bigint, x.n loop
    select * into e from public.events where id = (r->>'eid')::bigint for update;
    if not found then raise exception 'termin_unbekannt'; end if;
    m := r->>'mode';
    if m not in ('bus','ohne','warte') then raise exception 'unbekannter_modus'; end if;
    k := case when e.kids then greatest(0, least(8, coalesce((r->>'kids')::int, 0))) else 0 end;
    f := coalesce((r->>'fahrt')::int, 0);
    if m = 'ohne' then h := null; rk := null; f := 0;
    else
      if not e.bus then raise exception 'kein_bus'; end if;
      h := coalesce((r->>'hin')::int, 0); rk := (r->>'rueck')::int;
      if not public.stop_ok(e.stops, 'hin', h) or (rk is not null and not public.stop_ok(e.stops, 'rueck', rk)) then
        raise exception 'haltestelle_unbekannt';
      end if;
      if not public.fahrt_ok(e.hin, f) then raise exception 'fahrt_unbekannt'; end if;
    end if;
    st := case when m = 'warte' then 'warte' else 'an' end;
    em := nullif(lower(trim(coalesce(r->>'email', ''))), '');
    if em is not null and (length(em) > 200 or em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then raise exception 'email_ungueltig'; end if;
    u := null;
    if r->>'uid' is not null then
      select id into u from public.profiles where id = (r->>'uid')::uuid and status = 'aktiv';
      if u is null then raise exception 'nicht_gefunden'; end if;
    elsif em is not null then
      select id into u from public.profiles where lower(email) = em and status = 'aktiv';
    end if;
    if u is not null then
      -- Wer selbst abgesagt hat, wird durch eine Liste nicht wieder angemeldet
      select status into old_st from public.signups where event_id = e.id and user_id = u;
      if old_st = 'ab' then n_ab := n_ab + 1; continue; end if;
      insert into public.signups (event_id, user_id, status, kids, hin, rueck, fahrt)
        values (e.id, u, st, k, h, rk, f)
        on conflict (event_id, user_id) do update set status = excluded.status, kids = excluded.kids, hin = excluded.hin,
          rueck = excluded.rueck, fahrt = excluded.fahrt, why = '', offer_at = null, extra = 0, extra_at = null, extra_offer_at = null,
          updated_at = now(), created_at = case when public.signups.status = excluded.status then public.signups.created_at else now() end;
      n_mem := n_mem + 1;
    else
      nm := left(trim(coalesce(r->>'name', '')), 80);
      if length(nm) < 2 then raise exception 'name_fehlt'; end if;
      g := null;
      if em is not null then
        select id into g from public.guests x where x.event_id = e.id and lower(x.email) = em limit 1;
        if g is null then  -- vorher ohne E-Mail eingetragen: gleiche Person, Adresse ergänzen
          select id into g from public.guests x where x.event_id = e.id and x.email is null and lower(x.name) = lower(nm) limit 1;
        end if;
      else
        select id into g from public.guests x where x.event_id = e.id and lower(x.name) = lower(nm) limit 1;
      end if;
      if g is null then
        insert into public.guests (event_id, name, email, status, kids, hin, rueck, fahrt)
          values (e.id, nm, em, st, k, h, rk, f);
      else
        update public.guests x set name = nm, email = coalesce(em, x.email), status = st, kids = k, hin = h, rueck = rk, fahrt = f,
          created_at = case when x.status = st then x.created_at else now() end, updated_at = now()
        where x.id = g;
      end if;
      n_gast := n_gast + 1;
    end if;
  end loop;
  return jsonb_build_object('mitglieder', n_mem, 'ohne_konto', n_gast, 'hatte_abgesagt', n_ab);
end;
$$;

-- Wer importiert wurde und sich später registriert: Anmeldungen wandern beim Freischalten zum Konto
create or replace function public.guests_to_member() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'aktiv' and old.status is distinct from 'aktiv' and coalesce(new.email, '') <> '' then
    insert into public.signups (event_id, user_id, status, kids, hin, rueck, fahrt, created_at)
      select g.event_id, new.id, g.status, g.kids, g.hin, g.rueck, g.fahrt, g.created_at
      from public.guests g where lower(g.email) = lower(new.email)
      on conflict (event_id, user_id) do nothing;
    delete from public.guests g where lower(g.email) = lower(new.email);
  end if;
  return null;
end;
$$;
drop trigger if exists profiles_guests_to_member on public.profiles;
create trigger profiles_guests_to_member after update of status on public.profiles
  for each row execute function public.guests_to_member();

-- Admin trägt einen Gast ohne Konto ein oder ändert ihn. mode 'bus' | 'ohne' | 'warte' | 'nicht' (= löschen)
create or replace function public.admin_set_guest(eid bigint, gid uuid, p_name text, mode text, p_kids int default 0,
  p_hin int default null, p_rueck int default null, p_fahrt int default 0) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  e public.events%rowtype;
  old public.guests%rowtype;
  k int;
  h int;
  new_id uuid := gid;
begin
  if not (public.me_resp() or public.vorstand_darf('teilnehmer')) then raise exception 'keine_berechtigung'; end if;
  select * into e from public.events where events.id = eid for update;
  if not found then raise exception 'termin_unbekannt'; end if;
  if gid is not null then
    select * into old from public.guests g where g.id = gid and g.event_id = eid;
    if not found then raise exception 'nicht_gefunden'; end if;
  end if;
  if mode = 'nicht' then
    delete from public.guests g where g.id = gid;
    return null;
  end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'name_fehlt'; end if;
  k := case when e.kids then greatest(0, least(8, coalesce(p_kids, 0))) else 0 end;
  h := case when mode = 'ohne' then null else coalesce(p_hin, old.hin, 0) end;
  if mode in ('bus','warte') then
    if not e.bus then raise exception 'kein_bus'; end if;
    if not (public.stop_ok(e.stops, 'hin', h) or old.hin = h)
       or (p_rueck is not null and not (public.stop_ok(e.stops, 'rueck', p_rueck) or old.rueck = p_rueck)) then
      raise exception 'haltestelle_unbekannt';
    end if;
  elsif mode <> 'ohne' then
    raise exception 'unbekannter_modus';
  end if;
  if mode <> 'ohne' and not public.fahrt_ok(e.hin, p_fahrt) then raise exception 'fahrt_unbekannt'; end if;
  if mode = 'bus' and 1 + k > e.seats - public.seats_used(eid) + coalesce(case when old.status = 'an' and old.hin is not null then 1 + old.kids end, 0) then
    raise exception 'zu_wenig_plaetze';
  end if;
  if gid is null then
    insert into public.guests (event_id, name, status, kids, hin, rueck, fahrt)
      values (eid, left(trim(p_name), 80), case when mode = 'warte' then 'warte' else 'an' end, k, h,
        case when mode = 'ohne' then null else p_rueck end, coalesce(p_fahrt, 0))
      returning guests.id into new_id;
  else
    update public.guests g set name = left(trim(p_name), 80), status = case when mode = 'warte' then 'warte' else 'an' end,
      kids = k, hin = h, rueck = case when mode = 'ohne' then null else p_rueck end, fahrt = coalesce(p_fahrt, 0),
      created_at = case when mode = 'warte' and g.status = 'warte' then g.created_at else now() end, updated_at = now()
    where g.id = gid;
  end if;
  return new_id;
end;
$$;

create or replace function public.drop_extra(eid bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.me_active() then raise exception 'nicht_freigeschaltet'; end if;
  perform 1 from public.events where id = eid for update;
  update public.signups set extra = 0, extra_at = null, extra_offer_at = null, updated_at = now()
    where event_id = eid and user_id = auth.uid() and extra > 0;
  perform public.promote(eid);
end;
$$;

-- Admin ändert die Anmeldung eines Mitglieds: mode 'bus' | 'ohne' (fährt privat) | 'warte' | 'nicht' (abmelden)
-- Die Kindergrenze aus dem Profil gilt hier nicht (der Admin entscheidet), die Platzzahl des Busses schon.
create or replace function public.admin_set_signup(eid bigint, uid uuid, mode text, p_kids int default 0,
  p_hin int default null, p_rueck int default null, p_fahrt int default 0) returns text
language plpgsql security definer set search_path = '' as $$
declare
  e public.events%rowtype;
  old public.signups%rowtype;
  p public.profiles%rowtype;
  k int;
  h int;
  txt text;
begin
  if not (public.me_resp() or public.vorstand_darf('teilnehmer')) then raise exception 'keine_berechtigung'; end if;
  select * into e from public.events where id = eid for update;
  if not found then raise exception 'termin_unbekannt'; end if;
  select * into p from public.profiles where id = uid and status = 'aktiv';
  if not found then raise exception 'nicht_gefunden'; end if;
  select * into old from public.signups where event_id = eid and user_id = uid;
  k := case when e.kids then greatest(0, least(8, coalesce(p_kids, 0))) else 0 end;
  h := coalesce(p_hin, old.hin, 0);
  if mode in ('bus','warte') then
    if not e.bus then raise exception 'kein_bus'; end if;
    if not (public.stop_ok(e.stops, 'hin', h) or old.hin = h)
       or (p_rueck is not null and not (public.stop_ok(e.stops, 'rueck', p_rueck) or old.rueck = p_rueck)) then
      raise exception 'haltestelle_unbekannt';
    end if;
  end if;
  if mode in ('bus','warte') and not public.fahrt_ok(e.hin, p_fahrt) then raise exception 'fahrt_unbekannt'; end if;
  if mode = 'bus' then
    if 1 + k > e.seats - public.seats_used(eid, uid) then raise exception 'zu_wenig_plaetze'; end if;
    insert into public.signups (event_id, user_id, status, kids, hin, rueck, fahrt)
      values (eid, uid, 'an', k, h, p_rueck, coalesce(p_fahrt, 0))
      on conflict (event_id, user_id) do update set status = 'an', kids = excluded.kids, hin = excluded.hin,
        rueck = excluded.rueck, fahrt = excluded.fahrt, why = '', offer_at = null,
        extra = 0, extra_at = null, extra_offer_at = null, updated_at = now();
    txt := 'Du hast einen Platz im Bus' || case when k > 0 then ' mit ' || k || case when k = 1 then ' Kind' else ' Kindern' end else '' end
      || '. Einstieg: ' || public.html_esc(coalesce(public.stop_name(e.stops, 'hin', h), 'Haltestelle ' || (h + 1))) || '. '
      || case when p_rueck is null then 'Ohne Rückfahrt.'
         else 'Ausstieg: ' || public.html_esc(coalesce(public.stop_name(e.stops, 'rueck', p_rueck), 'Haltestelle ' || (p_rueck + 1))) || '.' end;
  elsif mode = 'ohne' then
    insert into public.signups (event_id, user_id, status, kids)
      values (eid, uid, 'an', k)
      on conflict (event_id, user_id) do update set status = 'an', kids = excluded.kids, hin = null, rueck = null,
        fahrt = 0, why = '', offer_at = null, extra = 0, extra_at = null, extra_offer_at = null, updated_at = now();
    txt := 'Du bist dabei und fährst privat (ohne Bus).';
  elsif mode = 'warte' then
    insert into public.signups (event_id, user_id, status, kids, hin, rueck, fahrt, created_at)
      values (eid, uid, 'warte', k, h, p_rueck, coalesce(p_fahrt, 0), now())
      on conflict (event_id, user_id) do update set status = 'warte', kids = excluded.kids, hin = excluded.hin,
        rueck = excluded.rueck, fahrt = excluded.fahrt, why = '', offer_at = null,
        extra = 0, extra_at = null, extra_offer_at = null, updated_at = now(),
        created_at = case when public.signups.status = 'warte' then public.signups.created_at else now() end;
    txt := 'Du stehst auf der Warteliste für den Bus' || case when k > 0 then ' (mit ' || k || case when k = 1 then ' Kind)' else ' Kindern)' end else '' end
      || '.';
  elsif mode = 'nicht' then
    insert into public.signups (event_id, user_id, status, kids, hin, rueck, fahrt, why)
      values (eid, uid, 'ab', 0, null, null, 0, 'vom Admin abgemeldet')
      on conflict (event_id, user_id) do update set status = 'ab', kids = 0, hin = null, rueck = null, fahrt = 0,
        why = 'vom Admin abgemeldet', offer_at = null, extra = 0, extra_at = null, extra_offer_at = null, updated_at = now();
    -- zählt nicht als eigene Abmeldung des Mitglieds
    delete from public.cancellations where event_id = eid and user_id = uid;
    txt := 'Du bist für diesen Termin abgemeldet.';
  else
    raise exception 'unbekannter_modus';
  end if;
  -- E-Mail nur beim Nachrücken von der Warteliste (Mitglied oder wartendes Kind bekommt einen Platz)
  if mode = 'bus' and p.notify_email and old.event_id is not null
     and (old.status = 'warte' or (old.status = 'an' and coalesce(old.extra, 0) > 0 and k > old.kids)) then
    perform public.send_mail(p.email, 'Du hast einen Busplatz: ' || e.title,
      '<h2>Du bist von der Warteliste nachgerückt</h2><p><b>' || public.html_esc(e.title) || ', ' || to_char(e.date, 'DD.MM.YYYY') || '</b></p><p>'
      || txt || '</p><p>Der Platz ist fest gebucht. Kannst du doch nicht, sag bitte in der App ab.</p>');
  end if;
  return mode;
end;
$$;


-- Mehr Plätze im Bus: Warteliste sofort nachrücken lassen
create or replace function public.events_after_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.bus and (new.seats > old.seats or not old.bus) then
    perform public.promote(new.id);
  end if;
  return new;
end;
$$;
drop trigger if exists events_seats_changed on public.events;
-- Haltestellen mit Buchungen dürfen nicht verschwinden oder ausgeblendet werden
create or replace function public.events_check_stops() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.stops is distinct from old.stops and exists (
    select 1 from public.signups s where s.event_id = new.id and s.status in ('an','warte','angebot')
      and ((s.hin is not null and public.stop_name(old.stops,'hin',s.hin) is not null and not public.stop_ok(new.stops,'hin',s.hin))
        or (s.rueck is not null and public.stop_name(old.stops,'rueck',s.rueck) is not null and not public.stop_ok(new.stops,'rueck',s.rueck))))
     or new.stops is distinct from old.stops and exists (
    select 1 from public.guests s where s.event_id = new.id
      and ((s.hin is not null and public.stop_name(old.stops,'hin',s.hin) is not null and not public.stop_ok(new.stops,'hin',s.hin))
        or (s.rueck is not null and public.stop_name(old.stops,'rueck',s.rueck) is not null and not public.stop_ok(new.stops,'rueck',s.rueck)))) then
    raise exception 'haltestelle_belegt';
  end if;
  return new;
end;
$$;
drop trigger if exists events_stops_check on public.events;
create trigger events_stops_check before update on public.events
  for each row execute function public.events_check_stops();

create trigger events_seats_changed after update on public.events
  for each row execute function public.events_after_update();

-- Zahlen pro Termin für alle Mitglieder (ohne Namen)
drop function if exists public.event_stats();
create or replace function public.event_stats()
returns table (event_id bigint, used int, an int, ab int, warte int, angebot int, kids int, bus int, members int, my_wait_pos int, extra_warte int)
language sql stable security definer set search_path = '' as $$
  with m as (select count(*)::int n from public.profiles where status = 'aktiv'),
  w as (
    select q.event_id, q.user_id, row_number() over (partition by q.event_id order by q.k)::int pos from (
      select s.event_id, s.user_id, s.created_at k from public.signups s where s.status = 'warte'
      union all
      select s.event_id, s.user_id, s.extra_at from public.signups s where s.status = 'an' and s.extra > 0 and s.extra_offer_at is null
      union all
      select g.event_id, null, g.created_at from public.guests g where g.status = 'warte'
    ) q
  )
  select e.id,
    public.seats_used(e.id),
    (count(*) filter (where s.status = 'an') + (select count(*) from public.guests g where g.event_id = e.id and g.status = 'an'))::int,
    count(*) filter (where s.status = 'ab')::int,
    (count(*) filter (where s.status = 'warte') + (select count(*) from public.guests g where g.event_id = e.id and g.status = 'warte'))::int,
    count(*) filter (where s.status = 'angebot')::int,
    (coalesce(sum(s.kids) filter (where s.status = 'an'), 0) + (select coalesce(sum(g.kids), 0) from public.guests g where g.event_id = e.id and g.status = 'an'))::int,
    (count(*) filter (where s.status = 'an' and s.hin is not null) + (select count(*) from public.guests g where g.event_id = e.id and g.status = 'an' and g.hin is not null))::int,
    (select n from m),
    (select pos from w where w.event_id = e.id and w.user_id = auth.uid()),
    count(*) filter (where s.status = 'an' and s.extra > 0 and s.extra_offer_at is null)::int
  from public.events e left join public.signups s on s.event_id = e.id
  where public.me_active() and (e.visible or public.me_view())
  group by e.id;
$$;

-- ------------------------------------------------------------
-- Registrierung, Freischaltung, Mitgliederverwaltung
-- ------------------------------------------------------------

-- Schritt 2 der Registrierung: Name, Gruppe, Zustimmung. Benachrichtigt den Admin.
drop function if exists public.complete_registration(text, text);
create or replace function public.complete_registration(p_name text, p_grp text, p_kids int default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.profiles%rowtype;
  a record;
begin
  select * into p from public.profiles where id = auth.uid();
  if not found then raise exception 'kein_profil'; end if;
  if p.name <> '' then raise exception 'schon_registriert'; end if;  -- den Namen ändert danach niemand mehr selbst
  if length(trim(coalesce(p_name,''))) < 2 then raise exception 'name_fehlt'; end if;
  update public.profiles set name = left(trim(p_name), 80),
    grp = case when p_grp in ('haes','guggi','beides','passiv') then p_grp else 'haes' end,
    consent_at = now(),
    kids_u16 = case when p_kids between 0 and 8 then p_kids else kids_u16 end
  where id = auth.uid();
  if p.status = 'offen' and p.name = '' then
    -- Steht die bestätigte E-Mail-Adresse auf der Mitgliederliste, direkt freischalten
    if exists (select 1 from public.member_list m where m.email = lower(p.email)) then
      update public.profiles set status = 'aktiv' where id = auth.uid();
      perform public.send_mail(p.email, 'Dein Zugang ist freigeschaltet',
        '<h2>Willkommen, ' || public.html_esc(trim(p_name)) || '!</h2><p>Dein Zugang zur App der Narrengilde Oberried ist freigeschaltet. Du kannst dich jetzt mit deiner E-Mail-Adresse und deinem Passwort anmelden.</p>');
      return;
    end if;
    -- Höchstens 10 Hinweise pro Tag, die offenen Registrierungen zeigt die App ohnehin an
    if public.mail_ok('registrierung', 10) then
    for a in select m as email from public.verwalter_mails() m loop
      perform public.send_mail(a.email, 'Neue Registrierung: ' || left(trim(p_name), 80),
        '<h2>Neue Registrierung</h2><p><b>' || public.html_esc(trim(p_name)) || '</b> (' || public.html_esc(p.email)
        || ') hat sich registriert und wartet auf die Freischaltung.</p><p>Freischalten in der App unter Verwaltung, Mitglieder.</p>');
    end loop;
    end if;
  end if;
end;
$$;

create or replace function public.approve_member(uid uuid, p_role text default 'mitglied') returns void
language plpgsql security definer set search_path = '' as $$
declare p public.profiles%rowtype;
begin
  -- Manager schalten frei, als Manager freischalten darf nur ein Admin
  if not public.me_resp() or (p_role = 'verantwortlich' and not public.me_approver()) then raise exception 'keine_berechtigung'; end if;
  update public.profiles set status = 'aktiv',
    role = case when p_role in ('verantwortlich','vorstand') then p_role else 'mitglied' end
  where id = uid and status = 'offen'
  returning * into p;
  if not found then raise exception 'nicht_gefunden'; end if;
  perform public.send_mail(p.email, 'Dein Zugang ist freigeschaltet',
    '<h2>Willkommen, ' || public.html_esc(p.name) || '!</h2><p>Dein Zugang zur App der Narrengilde Oberried ist freigeschaltet. Du kannst dich jetzt mit deiner E-Mail-Adresse und deinem Passwort anmelden.</p>');
end;
$$;

create or replace function public.reject_member(uid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.profiles%rowtype;
begin
  if not public.me_resp() then raise exception 'keine_berechtigung'; end if;
  select * into p from public.profiles where id = uid and status = 'offen';
  if not found then raise exception 'nicht_gefunden'; end if;
  perform public.send_mail(p.email, 'Deine Registrierung',
    '<p>Hallo ' || public.html_esc(p.name) || ',</p><p>deine Registrierung für die App der Narrengilde Oberried wurde nicht freigeschaltet. Deine Angaben wurden gelöscht. Bei Fragen wende dich bitte an den Vorstand.</p>');
  delete from auth.users where id = uid;
end;
$$;

-- Gruppe, Rolle und Freischalt-Recht ändern
create or replace function public.set_member(uid uuid, p_grp text default null, p_role text default null, p_approver boolean default null)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(1949);  -- Änderungen an Rechten nacheinander, damit immer ein Admin bleibt
  if not public.me_resp() then raise exception 'keine_berechtigung'; end if;
  -- Gruppe ändern alle Manager. Zwischen Mitglied und Vorstand wechseln dürfen Manager auch,
  -- Manager und Admins ernennen oder absetzen nur Admins.
  if (p_approver is not null
      or (p_role is not null and (p_role not in ('mitglied','vorstand')
          or coalesce((select role from public.profiles where id = uid), '') not in ('mitglied','vorstand')
          or coalesce((select approver from public.profiles where id = uid), false))))
     and not public.me_approver() then raise exception 'keine_berechtigung'; end if;
  if uid = auth.uid() and (p_approver is not null or p_role is not null) then raise exception 'eigene_rechte'; end if;
  update public.profiles set
    grp = case when p_grp in ('haes','guggi','beides','passiv') then p_grp else grp end,
    -- Admin-Recht gibt es nur zusammen mit der Rolle Manager
    role = case when p_role in ('mitglied','vorstand') then p_role
                when p_role = 'verantwortlich' or p_approver then 'verantwortlich' else role end,
    approver = case when p_role in ('mitglied','vorstand') then false
                    when p_approver is not null then p_approver
                    when (select role from public.profiles where id = uid) = 'vorstand' and p_role is null then false
                    else approver end
  where id = uid;
end;
$$;

-- Rechte des Vorstands einstellen (Manager und Admins)
create or replace function public.set_vorstand_rechte(p_termine boolean, p_teilnehmer boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.me_resp() then raise exception 'keine_berechtigung'; end if;
  insert into public.settings (key, value) values ('vorstand_rechte',
    jsonb_build_object('termine', coalesce(p_termine, false), 'teilnehmer', coalesce(p_teilnehmer, false))::text)
    on conflict (key) do update set value = excluded.value;
end;
$$;

-- Mitglied mit allen Daten löschen (Manager; Manager und Admins entfernen nur Admins)
create or replace function public.delete_member(uid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare eid bigint;
begin
  perform pg_advisory_xact_lock(1949);
  if not public.me_resp() then raise exception 'keine_berechtigung'; end if;
  if not public.me_approver() and exists (select 1 from public.profiles where id = uid and (role = 'verantwortlich' or approver)) then
    raise exception 'keine_berechtigung';
  end if;
  if uid = auth.uid() then raise exception 'eigenes_konto'; end if;
  perform 1 from public.events where bus order by id for update;
  -- Auch von der Mitgliederliste nehmen, sonst würde eine neue Registrierung sofort wieder freigeschaltet
  delete from public.member_list where email in (select lower(email) from public.profiles where id = uid);
  delete from auth.users where id = uid;
  for eid in select id from public.events where bus order by id loop perform public.promote(eid); end loop;
end;
$$;

-- Eigenes Konto löschen (Recht auf Löschung)
create or replace function public.delete_me() returns void
language plpgsql security definer set search_path = '' as $$
declare eid bigint;
begin
  perform pg_advisory_xact_lock(1949);
  if (select approver from public.profiles where id = auth.uid())
     and not exists (select 1 from public.profiles where approver and status = 'aktiv' and id <> auth.uid()) then
    raise exception 'letzter_admin';
  end if;
  perform 1 from public.events where bus order by id for update;
  delete from auth.users where id = auth.uid();
  for eid in select id from public.events where bus order by id loop perform public.promote(eid); end loop;
end;
$$;

-- Anmeldungen nach der Saison löschen (Datensparsamkeit). Aufruf durch den Admin.
-- Einstieg abhaken oder zurücknehmen. Setzt den Zustand (kein Umschalten), damit mehrere Helfer
-- gleichzeitig und bei Wiederholungen nach schlechtem Empfang dasselbe Ergebnis bekommen.
create or replace function public.set_checkin(eid bigint, p_dir text, p_on boolean, uid uuid default null, gid uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.me_view() then raise exception 'keine_berechtigung'; end if;
  if p_dir not in ('hin','rueck') or ((uid is null) = (gid is null)) then raise exception 'ungueltig'; end if;
  if not exists (select 1 from public.events where id = eid and bus) then raise exception 'termin_unbekannt'; end if;
  if p_on then
    if uid is not null and not exists (select 1 from public.signups where event_id = eid and user_id = uid and status = 'an' and hin is not null and (p_dir = 'hin' or rueck is not null))
       or gid is not null and not exists (select 1 from public.guests where event_id = eid and id = gid and status = 'an' and hin is not null and (p_dir = 'hin' or rueck is not null)) then
      raise exception 'nicht_im_bus';
    end if;
    insert into public.checkins (event_id, dir, user_id, guest_id) values (eid, p_dir, uid, gid)
      on conflict (event_id, dir, coalesce(user_id, guest_id)) do nothing;
  else
    delete from public.checkins where event_id = eid and dir = p_dir and coalesce(user_id, guest_id) = coalesce(uid, gid);
  end if;
end;
$$;

create or replace function public.clear_season(before date) returns integer
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not public.me_resp() then raise exception 'keine_berechtigung'; end if;
  delete from public.checkins c using public.events e where e.id = c.event_id and e.date < before;
  delete from public.signups s using public.events e where e.id = s.event_id and e.date < before;
  get diagnostics n = row_count;
  delete from public.cancellations c using public.events e where e.id = c.event_id and e.date < before;
  delete from public.guests g using public.events e where e.id = g.event_id and e.date < before;
  return n;
end;
$$;

-- ------------------------------------------------------------
-- Zugriffsregeln (Row Level Security)
-- ------------------------------------------------------------
-- ------------------------------------------------------------
-- Mitgliederliste für die automatische Freischaltung
-- Nur über die Funktionen unten erreichbar, nur für Manager und Admins
-- ------------------------------------------------------------
create table if not exists public.member_list (
  email      text primary key,
  first_name text not null default '',
  last_name  text not null default '',
  created_at timestamptz not null default now()
);

-- Offene Registrierungen mit Treffer auf der Liste freischalten
create or replace function public.approve_listed() returns int
language plpgsql security definer set search_path = '' as $$
declare p public.profiles%rowtype; n int := 0;
begin
  for p in update public.profiles pr set status = 'aktiv'
           where pr.status = 'offen' and pr.name <> ''
             and exists (select 1 from public.member_list m where m.email = lower(pr.email))
           returning pr.* loop
    perform public.send_mail(p.email, 'Dein Zugang ist freigeschaltet',
      '<h2>Willkommen, ' || public.html_esc(p.name) || '!</h2><p>Dein Zugang zur App der Narrengilde Oberried ist freigeschaltet. Du kannst dich jetzt mit deiner E-Mail-Adresse und deinem Passwort anmelden.</p>');
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- p_rows: [{"email":..,"first_name":..,"last_name":..}, ...]
create or replace function public.member_list_import(p_rows jsonb, p_replace boolean default true) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare n int; t int; a int;
begin
  if not public.me_resp() then raise exception 'keine_berechtigung'; end if;
  if jsonb_typeof(p_rows) <> 'array' then raise exception 'liste_ungueltig'; end if;
  if p_replace then delete from public.member_list where true; end if;  -- ohne WHERE lehnt Supabase das Löschen über die App ab
  insert into public.member_list (email, first_name, last_name)
  select distinct on (e) e, left(trim(coalesce(r->>'first_name','')), 80), left(trim(coalesce(r->>'last_name','')), 80)
  from (select lower(trim(r->>'email')) e, r from jsonb_array_elements(p_rows) r) x
  where e ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
  on conflict (email) do update set first_name = excluded.first_name, last_name = excluded.last_name;
  get diagnostics n = row_count;
  select count(*) into t from public.member_list;
  a := public.approve_listed();
  return jsonb_build_object('imported', n, 'total', t, 'approved', a);
end;
$$;

create or replace function public.member_list_count() returns int
language sql stable security definer set search_path = '' as $$
  select case when public.me_resp() then (select count(*)::int from public.member_list) else null end;
$$;

create or replace function public.member_list_clear() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.me_resp() then raise exception 'keine_berechtigung'; end if;
  delete from public.member_list where true;
end;
$$;

alter table public.settings enable row level security;
alter table public.profiles enable row level security;
alter table public.events   enable row level security;
alter table public.signups  enable row level security;
alter table public.member_list enable row level security;
alter table public.guests enable row level security;
alter table public.cancellations enable row level security;
alter table public.checkins enable row level security;
alter table public.mail_counts enable row level security;

revoke all on public.settings from anon, authenticated;
revoke all on public.profiles from anon, authenticated;
revoke all on public.events   from anon, authenticated;
revoke all on public.signups  from anon, authenticated;
revoke all on public.member_list from anon, authenticated;
revoke all on public.guests from anon, authenticated;
grant select on public.guests to authenticated;
revoke all on public.cancellations from anon, authenticated;
revoke all on public.mail_counts from anon, authenticated;

grant select on public.profiles to authenticated;
grant update (notify_email, kids_u16) on public.profiles to authenticated;
grant select, insert, update, delete on public.events to authenticated;
grant select on public.signups to authenticated;
grant select on public.cancellations to authenticated;
revoke all on public.checkins from anon, authenticated;
grant select on public.checkins to authenticated;

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.me_view() or public.me_approver());
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists events_select on public.events;
create policy events_select on public.events for select to authenticated using (public.me_active() and (visible or public.me_view()));
drop policy if exists events_insert on public.events;
create policy events_insert on public.events for insert to authenticated with check (public.me_resp() or public.vorstand_darf('termine'));
drop policy if exists events_update on public.events;
create policy events_update on public.events for update to authenticated
  using (public.me_resp() or public.vorstand_darf('termine')) with check (public.me_resp() or public.vorstand_darf('termine'));
drop policy if exists events_delete on public.events;
create policy events_delete on public.events for delete to authenticated using (public.me_resp() or public.vorstand_darf('termine'));

drop policy if exists signups_select on public.signups;
create policy signups_select on public.signups for select to authenticated
  using (user_id = auth.uid() or public.me_view());

-- Gäste: Namen sehen nur Verantwortliche, geändert wird nur über admin_set_guest
drop policy if exists guests_select on public.guests;
create policy guests_select on public.guests for select to authenticated using (public.me_view());

-- Abmeldungen: Vorstand, Manager und Admins. Jedes Mitglied darf die eigenen Einträge abrufen (Auskunftsrecht)
drop policy if exists cancellations_select on public.cancellations;
create policy cancellations_select on public.cancellations for select to authenticated
  using (user_id = auth.uid() or public.me_view());

-- Einstiegsliste: sehen Vorstand, Manager und Admins, jedes Mitglied den eigenen Eintrag
drop policy if exists checkins_select on public.checkins;
create policy checkins_select on public.checkins for select to authenticated
  using (user_id = auth.uid() or public.me_view());

-- Funktionen: nur angemeldete Nutzer dürfen sie aufrufen, interne gar nicht
revoke execute on all functions in schema public from public, anon;
grant execute on function public.book(bigint, text, int, int, int, int, text, boolean) to authenticated;
grant execute on function public.admin_set_signup(bigint, uuid, text, int, int, int, int) to authenticated;
grant execute on function public.admin_set_guest(bigint, uuid, text, text, int, int, int, int) to authenticated;
grant execute on function public.import_signups(jsonb) to authenticated;
revoke execute on function public.guests_to_member() from authenticated;
grant execute on function public.drop_extra(bigint) to authenticated;
grant execute on function public.withdraw(bigint) to authenticated;
grant execute on function public.event_stats() to authenticated;
grant execute on function public.complete_registration(text, text, int) to authenticated;
grant execute on function public.approve_member(uuid, text) to authenticated;
grant execute on function public.reject_member(uuid) to authenticated;
grant execute on function public.set_member(uuid, text, text, boolean) to authenticated;
grant execute on function public.delete_member(uuid) to authenticated;
grant execute on function public.delete_me() to authenticated;
grant execute on function public.clear_season(date) to authenticated;
grant execute on function public.set_checkin(bigint, text, boolean, uuid, uuid) to authenticated;
grant execute on function public.me_active() to authenticated;
grant execute on function public.me_resp() to authenticated;
grant execute on function public.me_view() to authenticated;
grant execute on function public.vorstand_rechte() to authenticated;
grant execute on function public.set_vorstand_rechte(boolean, boolean) to authenticated;
grant execute on function public.vorstand_darf(text) to authenticated;
grant execute on function public.me_approver() to authenticated;
grant execute on function public.member_list_import(jsonb, boolean) to authenticated;
grant execute on function public.member_list_count() to authenticated;
grant execute on function public.member_list_clear() to authenticated;
revoke execute on function public.approve_listed() from authenticated;
revoke execute on function public.verwalter_mails() from authenticated;
revoke execute on function public.checkins_cleanup() from authenticated;
revoke execute on function public.events_check_stops() from authenticated;
revoke execute on function public.stop_name(jsonb, text, int) from authenticated;
revoke execute on function public.stop_ok(jsonb, text, int) from authenticated;
revoke execute on function public.send_mail(text, text, text) from authenticated;
revoke execute on function public.mail_ok(text, int) from authenticated;
revoke execute on function public.fahrt_ok(text, int) from authenticated;
revoke execute on function public.promote(bigint, uuid) from authenticated;
revoke execute on function public.seats_used(bigint, uuid) from authenticated;

-- ------------------------------------------------------------
-- Frühere automatische Angebote abschaffen (Plätze teilt jetzt der Admin zu)
-- ------------------------------------------------------------
select cron.unschedule(jobid) from cron.job where jobname = 'angebote-ablaufen';
update public.signups set status = 'warte', offer_at = null, updated_at = now() where status = 'angebot';
update public.signups set extra_offer_at = null where extra_offer_at is not null;
drop function if exists public.accept_offer(bigint);
drop function if exists public.decline_offer(bigint);
drop function if exists public.accept_extra(bigint);
drop function if exists public.expire_offers();
