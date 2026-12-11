-- Mitfahr-App: Datenbank-Schema für Supabase (PostgreSQL + Row Level Security)
-- Ausführen im Supabase-Dashboard → SQL Editor (oder mit `supabase db push`).
-- Danach supabase/admin.local.sql ausführen (trägt die Admin-E-Mail ein).

create extension if not exists pgcrypto;

-- =====================================================================
-- Admin-Konfiguration (serverseitig, nicht in der Oberfläche änderbar)
-- =====================================================================
create table if not exists public.admin_config (
  email text primary key
);
alter table public.admin_config enable row level security;
-- keine Policies: niemand außer dem Datenbank-Besitzer kann sie lesen oder ändern
revoke all on public.admin_config from anon, authenticated;

create or replace function public.ist_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.admin_config a
    where lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- =====================================================================
-- Tabellen
-- =====================================================================
create table if not exists public.profil (
  id uuid primary key references auth.users on delete cascade,
  email text not null,
  google_id text,
  name text,
  profilbild_pfad text,
  heimadresse text,
  heim_lat double precision,
  heim_lng double precision,
  heimweg_min_ohne_auto int check (heimweg_min_ohne_auto between 0 and 600),
  rolle text not null default 'mitfahrer' check (rolle in ('admin', 'mitfahrer')),
  status text not null default 'wartend' check (status in ('wartend', 'freigeschaltet', 'gesperrt', 'abgelehnt')),
  datenschutz_zugestimmt_am timestamptz,
  eltern_zustimmung boolean,
  erstellt_am timestamptz not null default now()
);

-- Bewertung in eigener Tabelle: Row Level Security wirkt auf Zeilen, nicht auf Spalten.
-- So sehen Mitfahrer ihre Sterne garantiert nie (auch nicht über die API).
create table if not exists public.bewertung (
  user_id uuid primary key references public.profil on delete cascade,
  sterne int not null check (sterne between 0 and 5),
  notiz text,
  geaendert_am timestamptz not null default now()
);

create table if not exists public.einstellungen (
  id int primary key default 1 check (id = 1),
  heimadresse text not null default '',
  heim_lat double precision,
  heim_lng double precision,
  schuladresse text not null default '',
  schul_lat double precision,
  schul_lng double precision,
  treffpunkt text not null default 'Beim Auto auf meinem Stammplatz am Schulparkplatz',
  standard_ziel text not null default 'Bahnhof Marchtrenk',
  standard_ziel_lat double precision default 48.19922,
  standard_ziel_lng double precision default 14.09536,
  standard_verbrauch numeric not null default 8,
  standard_spritpreis numeric not null default 1.90,
  verschleiss_aktiv boolean not null default false,
  verschleiss_eur_km numeric not null default 0.05,
  bruder_name text not null default 'Bruder',
  bruder_bild_pfad text,
  bruder_zeitfenster_min int not null default 15,
  max_umweg_km numeric not null default 10,
  gewicht_zuverlaessigkeit int not null default 70,
  gewicht_bewertung int not null default 30,
  preis_clever_eur numeric not null default 0.49,
  preis_red_bull_eur numeric not null default 1.59,
  pfand_eur numeric not null default 0.25,
  buchungsschluss_min int not null default 5,
  stornoschluss_min int not null default 5,
  kurzfristig_grenze_min int not null default 30,
  abfahrt_puffer_min int not null default 3 check (abfahrt_puffer_min between 0 and 5),
  plaetze_gesamt int not null default 4
);
insert into public.einstellungen (id) values (1) on conflict do nothing;

create table if not exists public.stundenplan (
  id uuid primary key default gen_random_uuid(),
  person text not null check (person in ('ich', 'bruder')),
  wochentag int not null check (wochentag between 1 and 7),
  unterrichtsende time not null,
  gueltig_ab date,
  gueltig_bis date
);

-- Unterrichtsende an konkreten Tagen (WebUntis-iCal-Import)
create table if not exists public.stundenplan_tag (
  id uuid primary key default gen_random_uuid(),
  person text not null check (person in ('ich', 'bruder')),
  datum date not null,
  unterrichtsende time not null,
  unique (person, datum)
);

create table if not exists public.stundenplan_quelle (
  person text primary key check (person in ('ich', 'bruder')),
  ical_url text,
  zuletzt_importiert timestamptz,
  import_von date,
  import_bis date
);

create table if not exists public.fahrt (
  id uuid primary key default gen_random_uuid(),
  datum date not null,
  abfahrtszeit time not null,
  plaetze_gesamt int not null default 4,
  bruder_faehrt_mit boolean not null default false,
  bruder_manuell_gesetzt boolean not null default false,
  buchungsschluss timestamptz,
  stornoschluss timestamptz,
  status text not null default 'vorgeschlagen' check (status in ('vorgeschlagen', 'geplant', 'abgesagt', 'abgeschlossen', 'verworfen')),
  verbrauch_l_100km numeric,
  spritpreis_eur numeric,
  verschleiss_eur_km numeric,
  basisdistanz_km numeric,
  basisdauer_min numeric,
  unterrichtsende_vorschlag time,
  quelle text not null default 'manuell' check (quelle in ('stundenplan', 'manuell')),
  absage_grund text,
  aktualisiert_am timestamptz not null default now(),
  erstellt_am timestamptz not null default now()
);
create index if not exists fahrt_datum on public.fahrt (datum);

create table if not exists public.buchung (
  id uuid primary key default gen_random_uuid(),
  fahrt_id uuid not null references public.fahrt on delete cascade,
  user_id uuid references public.profil on delete set null, -- gelöschte Konten bleiben anonym in der Statistik
  ziel_typ text check (ziel_typ in ('bahnhof', 'heimadresse', 'andere')),
  zieladresse text,
  ziel_lat double precision,
  ziel_lng double precision,
  umweg_km numeric,
  umweg_min numeric,
  extrakosten_eur numeric,
  fahrzeit_min numeric,
  strecke_km numeric,
  status text not null check (status in ('warteliste', 'ausstehend', 'angenommen', 'abgelehnt', 'zurueckgezogen', 'kurzfristig_abgesagt', 'gefahren', 'nicht_erschienen')),
  warteliste_position int,
  sitzplatz text check (sitzplatz in ('beifahrer', 'hinten_links', 'hinten_mitte', 'hinten_rechts')),
  nachricht text check (length(nachricht) <= 300),
  begruendung text,
  bin_beim_auto_am timestamptz,
  erstellt_am timestamptz not null default now(),
  entschieden_am timestamptz,
  storniert_am timestamptz,
  storno_minuten_vor_abfahrt int
);
create index if not exists buchung_fahrt on public.buchung (fahrt_id);
create index if not exists buchung_user on public.buchung (user_id);
-- pro Fahrt höchstens eine aktive Buchung pro Person
create unique index if not exists buchung_eine_aktive on public.buchung (fahrt_id, user_id)
  where status in ('warteliste', 'ausstehend', 'angenommen');

create table if not exists public.benachrichtigung (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profil on delete cascade,
  titel text not null,
  text text not null,
  fahrt_id uuid references public.fahrt on delete set null,
  gelesen boolean not null default false,
  erstellt_am timestamptz not null default now()
);
create index if not exists benachrichtigung_user on public.benachrichtigung (user_id, erstellt_am desc);

-- Zwischenspeicher für Routing-Ergebnisse (nur Edge Function, kein Zugriff aus der App)
create table if not exists public.routing_cache (
  schluessel text primary key,
  wert jsonb not null,
  erstellt_am timestamptz not null default now()
);
alter table public.routing_cache enable row level security;
revoke all on public.routing_cache from anon, authenticated;

-- =====================================================================
-- Hilfsfunktionen
-- =====================================================================
create or replace function public.ist_freigeschaltet() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profil where id = auth.uid() and status = 'freigeschaltet');
$$;

create or replace function public.fahrt_abfahrt(f public.fahrt) returns timestamptz
language sql stable as $$
  select (f.datum + f.abfahrtszeit) at time zone 'Europe/Vienna';
$$;

create or replace function public.freie_plaetze(p_fahrt uuid) returns int
language sql stable security definer set search_path = public as $$
  select greatest(0, f.plaetze_gesamt - (case when f.bruder_faehrt_mit then 1 else 0 end)
    - (select count(*) from public.buchung b where b.fahrt_id = f.id and b.status in ('angenommen', 'gefahren', 'nicht_erschienen')))::int
  from public.fahrt f where f.id = p_fahrt;
$$;

-- Zuverlässigkeit in % über die letzten 3 Monate (neue Mitfahrer: 100)
create or replace function public.zuverlaessigkeit(p_user uuid) returns int
language sql stable security definer set search_path = public as $$
  with z as (
    select count(*) filter (where b.status = 'gefahren') as gut,
           count(*) filter (where b.status in ('kurzfristig_abgesagt', 'nicht_erschienen')) as schlecht
    from public.buchung b join public.fahrt f on f.id = b.fahrt_id
    where b.user_id = p_user and f.datum >= (now() at time zone 'Europe/Vienna')::date - interval '3 months'
  )
  select case when gut + schlecht = 0 then 100 else round(100.0 * gut / (gut + schlecht))::int end from z;
$$;

-- Ranglisten-Punkte = Gewicht × Zuverlässigkeit + Gewicht × Sterne/5×100 (unbewertet = 3 Sterne)
create or replace function public.ranglisten_punkte(p_user uuid) returns int
language sql stable security definer set search_path = public as $$
  select round(
    (e.gewicht_zuverlaessigkeit * public.zuverlaessigkeit(p_user)
     + e.gewicht_bewertung * coalesce((select sterne from public.bewertung where user_id = p_user), 3) / 5.0 * 100)
    / greatest(1, e.gewicht_zuverlaessigkeit + e.gewicht_bewertung))::int
  from public.einstellungen e where e.id = 1;
$$;
revoke execute on function public.ranglisten_punkte(uuid) from anon, authenticated;
revoke execute on function public.zuverlaessigkeit(uuid) from anon, authenticated;

create or replace function public.benachrichtigen(p_user uuid, p_titel text, p_text text, p_fahrt uuid default null) returns void
language sql security definer set search_path = public as $$
  insert into public.benachrichtigung (user_id, titel, text, fahrt_id)
  select p_user, p_titel, p_text, p_fahrt where p_user is not null;
$$;
revoke execute on function public.benachrichtigen(uuid, text, text, uuid) from anon, authenticated;

create or replace function public.admin_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select id from public.profil where rolle = 'admin';
$$;
revoke execute on function public.admin_ids() from anon, authenticated;

-- =====================================================================
-- Trigger
-- =====================================================================

-- Neues Google-Konto → Profil anlegen (Admin anhand der E-Mail)
create or replace function public.neues_konto() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_admin boolean := exists (select 1 from public.admin_config where lower(email) = lower(new.email));
begin
  insert into public.profil (id, email, google_id, name, rolle, status)
  values (
    new.id, new.email,
    coalesce(new.raw_user_meta_data ->> 'provider_id', new.raw_user_meta_data ->> 'sub'),
    case when v_admin then new.raw_user_meta_data ->> 'full_name' else null end,
    case when v_admin then 'admin' else 'mitfahrer' end,
    case when v_admin then 'freigeschaltet' else 'wartend' end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
drop trigger if exists auth_neues_konto on auth.users;
create trigger auth_neues_konto after insert on auth.users for each row execute function public.neues_konto();

-- Rolle und Status darf nur der Admin ändern; Admin-Rolle hängt fest an der E-Mail
create or replace function public.profil_schutz() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.ist_admin() and coalesce(current_setting('mitfahr.intern', true), '') <> '1' then
    if new.status is distinct from old.status or new.rolle is distinct from old.rolle
       or new.email is distinct from old.email or new.id is distinct from old.id then
      raise exception 'NICHT_ERLAUBT';
    end if;
  end if;
  if new.rolle is distinct from old.rolle then
    raise exception 'NICHT_ERLAUBT';
  end if;
  -- Profil vollständig ausgefüllt → Admin Bescheid geben
  if old.datenschutz_zugestimmt_am is null and new.datenschutz_zugestimmt_am is not null and new.status = 'wartend' then
    perform public.benachrichtigen(a, 'Neuer Mitfahrer wartet', coalesce(new.name, new.email) || ' möchte mitfahren und wartet auf Freischaltung.')
    from public.admin_ids() a;
  end if;
  return new;
end;
$$;
drop trigger if exists profil_schutz on public.profil;
create trigger profil_schutz before update on public.profil for each row execute function public.profil_schutz();

-- Buchungs- und Stornoschluss aus der Abfahrt berechnen
create or replace function public.fahrt_fristen() returns trigger
language plpgsql security definer set search_path = public as $$
declare e public.einstellungen;
begin
  select * into e from public.einstellungen where id = 1;
  new.buchungsschluss := public.fahrt_abfahrt(new) - make_interval(mins => e.buchungsschluss_min);
  new.stornoschluss := public.fahrt_abfahrt(new) - make_interval(mins => e.stornoschluss_min);
  new.aktualisiert_am := now();
  return new;
end;
$$;
drop trigger if exists fahrt_fristen on public.fahrt;
create trigger fahrt_fristen before insert or update on public.fahrt for each row execute function public.fahrt_fristen();

-- Jede Änderung an Buchungen „berührt“ die Fahrt, damit alle per Realtime neu laden
create or replace function public.fahrt_beruehren() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.fahrt set aktualisiert_am = now() where id = coalesce(new.fahrt_id, old.fahrt_id);
  return null;
end;
$$;
drop trigger if exists buchung_beruehrt_fahrt on public.buchung;
create trigger buchung_beruehrt_fahrt after insert or update or delete on public.buchung for each row execute function public.fahrt_beruehren();

-- =====================================================================
-- Plätze, Warteliste, Nachrücken
-- =====================================================================
create or replace function public.plaetze_aktualisieren(p_fahrt uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  f public.fahrt;
  v_frei int;
  v_offen int;
  b record;
  i int := 0;
begin
  -- Aufruf durch Mitfahrer nur intern (aus anfrage_stellen/zurueckziehen), direkt nur durch den Admin
  if not public.ist_admin() and coalesce(current_setting('mitfahr.intern', true), '') <> '1' then
    raise exception 'NICHT_ERLAUBT';
  end if;
  select * into f from public.fahrt where id = p_fahrt for update;
  if not found then return; end if;
  v_frei := public.freie_plaetze(p_fahrt);
  select count(*) into v_offen from public.buchung where fahrt_id = p_fahrt and status = 'ausstehend';

  if f.status = 'geplant' and now() < f.buchungsschluss then
    if v_frei = 0 then
      -- voll: offene Anfragen kommen auf die Warteliste
      for b in select * from public.buchung where fahrt_id = p_fahrt and status = 'ausstehend' loop
        update public.buchung set status = 'warteliste' where id = b.id;
        perform public.benachrichtigen(b.user_id, 'Oh nein, voll', 'Die Fahrt ist inzwischen voll – du stehst jetzt auf der Warteliste.', p_fahrt);
      end loop;
    elsif v_frei > v_offen then
      -- Platz frei: die Besten der Warteliste rücken als Anfrage nach
      for b in
        select bu.* from public.buchung bu where bu.fahrt_id = p_fahrt and bu.status = 'warteliste'
        order by public.ranglisten_punkte(bu.user_id) desc, bu.erstellt_am
        limit v_frei - v_offen
      loop
        update public.buchung set status = 'ausstehend', warteliste_position = null where id = b.id;
        perform public.benachrichtigen(b.user_id, 'Ein Platz ist frei geworden!', 'Du bist von der Warteliste nachgerückt – deine Anfrage liegt jetzt beim Fahrer.', p_fahrt);
        perform public.benachrichtigen(a, 'Nachgerückt', coalesce((select name from public.profil where id = b.user_id), 'Jemand') || ' ist von der Warteliste nachgerückt.', p_fahrt)
        from public.admin_ids() a;
      end loop;
    end if;
  end if;

  -- Wartelistenplätze neu nummerieren (nach Ranglisten-Punkten, dann Anmeldezeit)
  for b in
    select bu.id from public.buchung bu where bu.fahrt_id = p_fahrt and bu.status = 'warteliste'
    order by public.ranglisten_punkte(bu.user_id) desc, bu.erstellt_am
  loop
    i := i + 1;
    update public.buchung set warteliste_position = i where id = b.id and warteliste_position is distinct from i;
  end loop;
  update public.buchung set warteliste_position = null
  where fahrt_id = p_fahrt and status <> 'warteliste' and warteliste_position is not null;
end;
$$;

-- =====================================================================
-- Aktionen der Mitfahrer
-- =====================================================================
create or replace function public.anfrage_stellen(
  p_fahrt uuid, p_ziel_typ text, p_zieladresse text, p_lat double precision, p_lng double precision,
  p_umweg_km numeric, p_umweg_min numeric, p_nachricht text, p_warteliste boolean
) returns public.buchung
language plpgsql security definer set search_path = public as $$
declare
  ich public.profil;
  f public.fahrt;
  e public.einstellungen;
  v_voll boolean;
  neu public.buchung;
begin
  select * into ich from public.profil where id = auth.uid();
  if ich.id is null or ich.status <> 'freigeschaltet' then raise exception 'NICHT_FREIGESCHALTET'; end if;
  if ich.profilbild_pfad is null or ich.heim_lat is null then raise exception 'PROFIL_UNVOLLSTAENDIG'; end if;
  select * into f from public.fahrt where id = p_fahrt for update;
  if not found then raise exception 'NICHT_GEFUNDEN'; end if;
  if f.status <> 'geplant' then raise exception 'NICHT_BUCHBAR'; end if;
  if now() >= f.buchungsschluss then raise exception 'SCHLUSS'; end if;
  if exists (select 1 from public.buchung where fahrt_id = p_fahrt and user_id = ich.id and status in ('warteliste', 'ausstehend', 'angenommen')) then
    raise exception 'DOPPELT';
  end if;
  select * into e from public.einstellungen where id = 1;
  if p_umweg_km > e.max_umweg_km then raise exception 'ZU_WEIT'; end if;
  if p_ziel_typ not in ('bahnhof', 'heimadresse', 'andere') then raise exception 'NICHT_ERLAUBT'; end if;
  v_voll := public.freie_plaetze(p_fahrt) = 0;
  if v_voll and not p_warteliste then raise exception 'VOLL'; end if;

  insert into public.buchung (fahrt_id, user_id, ziel_typ, zieladresse, ziel_lat, ziel_lng, umweg_km, umweg_min, nachricht, status)
  values (p_fahrt, ich.id, p_ziel_typ, left(p_zieladresse, 200), p_lat, p_lng, greatest(0, p_umweg_km), greatest(0, p_umweg_min),
          nullif(left(p_nachricht, 300), ''), case when v_voll then 'warteliste' else 'ausstehend' end)
  returning * into neu;

  perform public.benachrichtigen(a,
    case when v_voll then 'Neu auf der Warteliste' else 'Neue Mitfahr-Anfrage' end,
    coalesce(ich.name, 'Jemand') || ' möchte am ' || to_char(f.datum, 'DD.MM.') || ' mitfahren (' || left(p_zieladresse, 60) || ').', p_fahrt)
  from public.admin_ids() a;

  perform set_config('mitfahr.intern', '1', true);
  perform public.plaetze_aktualisieren(p_fahrt);
  perform set_config('mitfahr.intern', '', true);
  select * into neu from public.buchung where id = neu.id;
  return neu;
end;
$$;

create or replace function public.zurueckziehen(p_buchung uuid) returns public.buchung
language plpgsql security definer set search_path = public as $$
declare
  b public.buchung;
  f public.fahrt;
  e public.einstellungen;
  v_min int;
  v_status text;
begin
  select * into b from public.buchung where id = p_buchung and user_id = auth.uid() for update;
  if not found then raise exception 'NICHT_GEFUNDEN'; end if;
  if b.status not in ('warteliste', 'ausstehend', 'angenommen') then raise exception 'NICHT_ERLAUBT'; end if;
  select * into f from public.fahrt where id = b.fahrt_id;
  if f.status <> 'geplant' or now() >= f.stornoschluss then raise exception 'SCHLUSS'; end if;
  select * into e from public.einstellungen where id = 1;
  v_min := floor(extract(epoch from (public.fahrt_abfahrt(f) - now())) / 60);
  v_status := case when b.status in ('angenommen', 'ausstehend') and v_min < e.kurzfristig_grenze_min
                   then 'kurzfristig_abgesagt' else 'zurueckgezogen' end;
  update public.buchung
  set status = v_status, storniert_am = now(), storno_minuten_vor_abfahrt = v_min, bin_beim_auto_am = null, warteliste_position = null
  where id = b.id returning * into b;

  perform public.benachrichtigen(a,
    case when v_status = 'kurzfristig_abgesagt' then 'Kurzfristige Absage' else 'Mitfahrt zurückgezogen' end,
    coalesce((select name from public.profil where id = auth.uid()), 'Jemand') || ' hat zurückgezogen (' || v_min || ' Min. vor Abfahrt).', f.id)
  from public.admin_ids() a;

  perform set_config('mitfahr.intern', '1', true);
  perform public.plaetze_aktualisieren(f.id);
  perform set_config('mitfahr.intern', '', true);
  return b;
end;
$$;

create or replace function public.bin_beim_auto(p_buchung uuid, p_an boolean) returns void
language plpgsql security definer set search_path = public as $$
declare b public.buchung; f public.fahrt; v_min numeric;
begin
  select * into b from public.buchung where id = p_buchung and user_id = auth.uid();
  if not found or b.status <> 'angenommen' then raise exception 'NICHT_ERLAUBT'; end if;
  select * into f from public.fahrt where id = b.fahrt_id;
  v_min := extract(epoch from (public.fahrt_abfahrt(f) - now())) / 60;
  if p_an and (v_min > 15 or v_min < -30) then raise exception 'NICHT_ERLAUBT'; end if;
  update public.buchung set bin_beim_auto_am = case when p_an then now() else null end where id = b.id;
end;
$$;

-- Was Mitfahrer von fremden Buchungen sehen: keine Adressen, keine Notizen, keine Punkte
create or replace function public.fahrt_teilnehmer() returns table (
  id uuid, fahrt_id uuid, user_id uuid, status text, sitzplatz text, warteliste_position int,
  ziel_lat double precision, ziel_lng double precision, bin_beim_auto_am timestamptz, erstellt_am timestamptz, entschieden_am timestamptz
)
language sql stable security definer set search_path = public as $$
  select b.id, b.fahrt_id, b.user_id, b.status, b.sitzplatz, null::int,
         case when b.status in ('angenommen', 'gefahren') then b.ziel_lat end,
         case when b.status in ('angenommen', 'gefahren') then b.ziel_lng end,
         b.bin_beim_auto_am, b.erstellt_am, b.entschieden_am
  from public.buchung b join public.fahrt f on f.id = b.fahrt_id
  where public.ist_freigeschaltet()
    and f.status in ('geplant', 'abgesagt', 'abgeschlossen')
    and f.datum >= (now() at time zone 'Europe/Vienna')::date - 1
    and b.status in ('warteliste', 'ausstehend', 'angenommen', 'gefahren');
$$;

-- Name und Bild aller freigeschalteten Personen (für Sitzplan und Bilderreihe)
create or replace function public.personen() returns table (id uuid, name text, profilbild_pfad text, rolle text)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.profilbild_pfad, p.rolle from public.profil p
  where public.ist_freigeschaltet() and p.status = 'freigeschaltet';
$$;

-- =====================================================================
-- Admin-Aktionen
-- =====================================================================
create or replace function public.profil_status_setzen(p_user uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.ist_admin() then raise exception 'NICHT_ERLAUBT'; end if;
  update public.profil set status = p_status where id = p_user and rolle = 'mitfahrer';
  if p_status = 'freigeschaltet' then
    perform public.benachrichtigen(p_user, 'Du bist freigeschaltet!', 'Einsteigen bitte – ab jetzt kannst du Fahrten buchen.');
  end if;
end;
$$;

create or replace function public.konto_loeschen() returns void
language plpgsql security definer set search_path = public, auth as $$
declare v uuid := auth.uid();
begin
  if v is null then raise exception 'NICHT_ERLAUBT'; end if;
  if exists (select 1 from public.profil where id = v and rolle = 'admin') then raise exception 'NICHT_ERLAUBT'; end if;
  update public.buchung set zieladresse = null, ziel_lat = null, ziel_lng = null, nachricht = null where user_id = v;
  delete from auth.users where id = v; -- löscht über „on delete cascade“ auch das Profil
end;
$$;

create or replace function public.admin_user_loeschen(p_user uuid) returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if not public.ist_admin() then raise exception 'NICHT_ERLAUBT'; end if;
  if exists (select 1 from public.profil where id = p_user and rolle = 'admin') then raise exception 'NICHT_ERLAUBT'; end if;
  update public.buchung set zieladresse = null, ziel_lat = null, ziel_lng = null, nachricht = null where user_id = p_user;
  delete from auth.users where id = p_user;
end;
$$;

-- Genaue Adressen nach 12 Monaten löschen (km und € bleiben für die Statistik)
create or replace function public.adressen_bereinigen() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.ist_admin() then raise exception 'NICHT_ERLAUBT'; end if;
  update public.buchung b set zieladresse = null, ziel_lat = null, ziel_lng = null
  from public.fahrt f
  where f.id = b.fahrt_id and f.datum < (now() - interval '12 months')::date and (b.zieladresse is not null or b.ziel_lat is not null);
end;
$$;

-- Sicherheitsnetz für pg_cron: vergangene Fahrten abschließen, angenommene gelten als „gefahren“
create or replace function public.fahrten_abschliessen() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.ist_admin() then raise exception 'NICHT_ERLAUBT'; end if;
  update public.buchung b set status = 'gefahren'
  from public.fahrt f where f.id = b.fahrt_id and f.status = 'geplant' and b.status = 'angenommen'
    and public.fahrt_abfahrt(f) < now() - interval '3 hours';
  update public.buchung b set status = 'abgelehnt', begruendung = 'Fahrt ist vorbei', warteliste_position = null
  from public.fahrt f where f.id = b.fahrt_id and f.status = 'geplant' and b.status in ('ausstehend', 'warteliste')
    and public.fahrt_abfahrt(f) < now() - interval '3 hours';
  update public.fahrt f set status = 'abgeschlossen',
    verbrauch_l_100km = coalesce(f.verbrauch_l_100km, e.standard_verbrauch),
    spritpreis_eur = coalesce(f.spritpreis_eur, e.standard_spritpreis),
    verschleiss_eur_km = coalesce(f.verschleiss_eur_km, case when e.verschleiss_aktiv then e.verschleiss_eur_km else 0 end)
  from public.einstellungen e
  where e.id = 1 and f.status = 'geplant' and public.fahrt_abfahrt(f) < now() - interval '3 hours';
  update public.fahrt set status = 'verworfen' where status = 'vorgeschlagen' and datum < (now() at time zone 'Europe/Vienna')::date;
end;
$$;

-- Nur angemeldete Nutzer dürfen die öffentlichen Funktionen aufrufen
revoke execute on function public.plaetze_aktualisieren(uuid) from anon;
revoke execute on function public.anfrage_stellen(uuid, text, text, double precision, double precision, numeric, numeric, text, boolean) from anon;
revoke execute on function public.zurueckziehen(uuid) from anon;
revoke execute on function public.bin_beim_auto(uuid, boolean) from anon;
revoke execute on function public.fahrt_teilnehmer() from anon;
revoke execute on function public.personen() from anon;
revoke execute on function public.profil_status_setzen(uuid, text) from anon;
revoke execute on function public.konto_loeschen() from anon;
revoke execute on function public.admin_user_loeschen(uuid) from anon;
revoke execute on function public.adressen_bereinigen() from anon;
revoke execute on function public.fahrten_abschliessen() from anon;

-- =====================================================================
-- Row Level Security
-- =====================================================================
alter table public.profil enable row level security;
alter table public.bewertung enable row level security;
alter table public.einstellungen enable row level security;
alter table public.stundenplan enable row level security;
alter table public.stundenplan_tag enable row level security;
alter table public.stundenplan_quelle enable row level security;
alter table public.fahrt enable row level security;
alter table public.buchung enable row level security;
alter table public.benachrichtigung enable row level security;

-- Profil: eigenes lesen/ändern, Admin alles
drop policy if exists profil_lesen on public.profil;
create policy profil_lesen on public.profil for select to authenticated using (id = auth.uid() or public.ist_admin());
drop policy if exists profil_aendern on public.profil;
create policy profil_aendern on public.profil for update to authenticated using (id = auth.uid() or public.ist_admin()) with check (id = auth.uid() or public.ist_admin());

-- Bewertung: ausschließlich Admin
drop policy if exists bewertung_admin on public.bewertung;
create policy bewertung_admin on public.bewertung for all to authenticated using (public.ist_admin()) with check (public.ist_admin());

-- Einstellungen: freigeschaltete lesen, Admin ändert
drop policy if exists einstellungen_lesen on public.einstellungen;
create policy einstellungen_lesen on public.einstellungen for select to authenticated using (public.ist_freigeschaltet() or public.ist_admin());
drop policy if exists einstellungen_aendern on public.einstellungen;
create policy einstellungen_aendern on public.einstellungen for update to authenticated using (public.ist_admin()) with check (public.ist_admin());

-- Stundenpläne: nur Admin
drop policy if exists stundenplan_admin on public.stundenplan;
create policy stundenplan_admin on public.stundenplan for all to authenticated using (public.ist_admin()) with check (public.ist_admin());
drop policy if exists stundenplan_tag_admin on public.stundenplan_tag;
create policy stundenplan_tag_admin on public.stundenplan_tag for all to authenticated using (public.ist_admin()) with check (public.ist_admin());
drop policy if exists stundenplan_quelle_admin on public.stundenplan_quelle;
create policy stundenplan_quelle_admin on public.stundenplan_quelle for all to authenticated using (public.ist_admin()) with check (public.ist_admin());

-- Fahrten: freigeschaltete sehen bestätigte Fahrten, Admin alles
drop policy if exists fahrt_lesen on public.fahrt;
create policy fahrt_lesen on public.fahrt for select to authenticated
  using (public.ist_admin() or (public.ist_freigeschaltet() and status in ('geplant', 'abgesagt', 'abgeschlossen')));
drop policy if exists fahrt_admin on public.fahrt;
create policy fahrt_admin on public.fahrt for all to authenticated using (public.ist_admin()) with check (public.ist_admin());

-- Buchungen: eigene lesen (Änderungen nur über die Funktionen oben), Admin alles
drop policy if exists buchung_lesen on public.buchung;
create policy buchung_lesen on public.buchung for select to authenticated using (user_id = auth.uid() or public.ist_admin());
drop policy if exists buchung_admin on public.buchung;
create policy buchung_admin on public.buchung for all to authenticated using (public.ist_admin()) with check (public.ist_admin());

-- Benachrichtigungen: eigene lesen und als gelesen markieren; Admin darf an alle schreiben
drop policy if exists benachrichtigung_lesen on public.benachrichtigung;
create policy benachrichtigung_lesen on public.benachrichtigung for select to authenticated using (user_id = auth.uid());
drop policy if exists benachrichtigung_gelesen on public.benachrichtigung;
create policy benachrichtigung_gelesen on public.benachrichtigung for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists benachrichtigung_admin on public.benachrichtigung;
create policy benachrichtigung_admin on public.benachrichtigung for insert to authenticated with check (public.ist_admin());

-- =====================================================================
-- Storage: privater Bucket für Profilbilder (nur für Freigeschaltete sichtbar)
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bilder', 'bilder', false, 524288, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists bilder_lesen on storage.objects;
create policy bilder_lesen on storage.objects for select to authenticated
  using (bucket_id = 'bilder' and (public.ist_freigeschaltet() or public.ist_admin() or (storage.foldername(name))[1] = auth.uid()::text));
drop policy if exists bilder_hochladen on storage.objects;
create policy bilder_hochladen on storage.objects for insert to authenticated
  with check (bucket_id = 'bilder' and ((storage.foldername(name))[1] = auth.uid()::text or public.ist_admin()));
drop policy if exists bilder_aendern on storage.objects;
create policy bilder_aendern on storage.objects for update to authenticated
  using (bucket_id = 'bilder' and ((storage.foldername(name))[1] = auth.uid()::text or public.ist_admin()));
drop policy if exists bilder_loeschen on storage.objects;
create policy bilder_loeschen on storage.objects for delete to authenticated
  using (bucket_id = 'bilder' and ((storage.foldername(name))[1] = auth.uid()::text or public.ist_admin()));

-- =====================================================================
-- Realtime: Änderungen live an die App schicken
-- =====================================================================
do $$
begin
  begin alter publication supabase_realtime add table public.fahrt; exception when others then null; end;
  begin alter publication supabase_realtime add table public.buchung; exception when others then null; end;
  begin alter publication supabase_realtime add table public.benachrichtigung; exception when others then null; end;
  begin alter publication supabase_realtime add table public.profil; exception when others then null; end;
end $$;
