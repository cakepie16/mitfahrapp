-- Mitfahr-App: mehrere Fahrer
-- Mitfahrer können sich als Fahrer melden. Nach Freischaltung durch den Admin legen sie eigene
-- Fahrten an und verwalten deren Anfragen. Der Admin bleibt Admin und sieht/darf alles.
-- Fahrten mit fahrer_id = null gehören dem Admin (wie bisher). Nur Ergänzungen – bestehende
-- Daten bleiben unverändert. Kann gefahrlos mehrfach ausgeführt werden.

-- ---------------------------------------------------------------------
-- Fahrer und ihre Einstellungen
-- ---------------------------------------------------------------------
create table if not exists public.fahrer (
  user_id uuid primary key references public.profil on delete cascade,
  status text not null default 'beantragt' check (status in ('beantragt', 'aktiv', 'gesperrt')),
  beantragt_am timestamptz not null default now(),
  heimadresse text not null default '',
  heim_lat double precision,
  heim_lng double precision,
  schuladresse text not null default '',
  schul_lat double precision,
  schul_lng double precision,
  treffpunkt text not null default 'Beim Auto am Schulparkplatz',
  standard_ziel text not null default 'Bahnhof Marchtrenk (Westbahnstraße 5)',
  standard_ziel_lat double precision default 48.19922,
  standard_ziel_lng double precision default 14.09536,
  wegpunkte jsonb not null default '[]'::jsonb,
  standard_verbrauch numeric not null default 7 check (standard_verbrauch between 0 and 50),
  standard_spritpreis numeric not null default 1.70 check (standard_spritpreis between 0 and 10),
  verschleiss_aktiv boolean not null default false,
  verschleiss_eur_km numeric not null default 0.05 check (verschleiss_eur_km between 0 and 5),
  max_umweg_km numeric not null default 10 check (max_umweg_km between 0 and 200),
  buchungsschluss_min int not null default 5 check (buchungsschluss_min between 0 and 1440),
  stornoschluss_min int not null default 5 check (stornoschluss_min between 0 and 1440),
  kurzfristig_grenze_min int not null default 30 check (kurzfristig_grenze_min between 0 and 1440),
  plaetze_gesamt int not null default 4 check (plaetze_gesamt between 1 and 6),
  auto_modell text check (auto_modell is null or char_length(auto_modell) <= 40),
  auto_farbe text check (auto_farbe is null or auto_farbe ~ '^#[0-9a-fA-F]{6}$'),
  autos jsonb not null default '[]'::jsonb check (jsonb_typeof(autos) = 'array' and jsonb_array_length(autos) <= 5),
  standard_auto_id text,
  check (char_length(treffpunkt) <= 200 and char_length(heimadresse) <= 200 and char_length(schuladresse) <= 200 and char_length(standard_ziel) <= 200)
);
alter table public.fahrer enable row level security;

-- Fahrten gehören einem Fahrer (leer = Admin)
alter table public.fahrt add column if not exists fahrer_id uuid references public.profil on delete cascade;
create index if not exists fahrt_fahrer_idx on public.fahrt (fahrer_id);

-- ---------------------------------------------------------------------
-- Hilfsfunktionen
-- ---------------------------------------------------------------------
-- Ist der angemeldete Nutzer ein freigeschalteter Fahrer?
create or replace function public.ist_fahrer() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.fahrer fa join public.profil p on p.id = fa.user_id
    where fa.user_id = auth.uid() and fa.status = 'aktiv' and p.status = 'freigeschaltet'
  );
$$;

-- Darf der angemeldete Nutzer diese Fahrt verwalten? (Admin: alle; Fahrer: eigene)
create or replace function public.ist_fahrer_von(p_fahrt uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.ist_admin()
    or (public.ist_fahrer() and exists (select 1 from public.fahrt where id = p_fahrt and fahrer_id = auth.uid()));
$$;

-- Wer bekommt Nachrichten zu einer Fahrt? Der Fahrer – bei Admin-Fahrten der Admin.
create or replace function public.fahrt_empfaenger(p_fahrt uuid) returns setof uuid
language sql stable security definer set search_path = public as $$
  select f.fahrer_id from public.fahrt f where f.id = p_fahrt and f.fahrer_id is not null
  union all
  select a from public.admin_ids() a where exists (select 1 from public.fahrt f where f.id = p_fahrt and f.fahrer_id is null);
$$;

-- Regeln und Kosten des Fahrers (Admin bzw. unbekannt: allgemeine Einstellungen)
create or replace function public.fahrer_regeln(p_fahrer uuid) returns table (
  max_umweg_km numeric, buchungsschluss_min int, stornoschluss_min int, kurzfristig_grenze_min int,
  verbrauch numeric, spritpreis numeric, verschleiss numeric
)
language sql stable security definer set search_path = public as $$
  select x.max_umweg_km, x.buchungsschluss_min, x.stornoschluss_min, x.kurzfristig_grenze_min, x.verbrauch, x.spritpreis, x.verschleiss from (
    select fa.max_umweg_km, fa.buchungsschluss_min, fa.stornoschluss_min, fa.kurzfristig_grenze_min,
           fa.standard_verbrauch, fa.standard_spritpreis, case when fa.verschleiss_aktiv then fa.verschleiss_eur_km else 0 end, 1 as rang
    from public.fahrer fa where p_fahrer is not null and fa.user_id = p_fahrer
    union all
    select e.max_umweg_km, e.buchungsschluss_min, e.stornoschluss_min, e.kurzfristig_grenze_min,
           e.standard_verbrauch, e.standard_spritpreis, case when e.verschleiss_aktiv then e.verschleiss_eur_km else 0 end, 2
    from public.einstellungen e where e.id = 1
  ) as x (max_umweg_km, buchungsschluss_min, stornoschluss_min, kurzfristig_grenze_min, verbrauch, spritpreis, verschleiss, rang)
  order by x.rang limit 1;
$$;

-- Fahrer-Schutz: Status ändert nur der Admin; Admin bekommt Bescheid, Fahrer bei Freischaltung
create or replace function public.fahrer_schutz() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if not public.ist_admin() then
      new.status := 'beantragt';
      new.beantragt_am := now();
    end if;
    perform public.benachrichtigen(a, 'Neuer Fahrer', coalesce((select name from public.profil where id = new.user_id), 'Jemand')
      || ' möchte Fahrer werden und wartet auf Freischaltung.')
    from public.admin_ids() a where new.status = 'beantragt';
    return new;
  end if;
  if new.user_id is distinct from old.user_id then raise exception 'NICHT_ERLAUBT'; end if;
  if new.status is distinct from old.status then
    if not public.ist_admin() then raise exception 'NICHT_ERLAUBT'; end if;
    if new.status = 'aktiv' then
      perform public.benachrichtigen(new.user_id, 'Du bist jetzt Fahrer!', 'Ab jetzt kannst du eigene Fahrten anlegen. Gute Fahrt!');
    elsif new.status = 'gesperrt' then
      perform public.benachrichtigen(new.user_id, 'Fahrer-Konto gesperrt', 'Du kannst gerade keine eigenen Fahrten anlegen. Sprich am besten mit dem Admin.');
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists fahrer_schutz on public.fahrer;
create trigger fahrer_schutz before insert or update on public.fahrer for each row execute function public.fahrer_schutz();

-- Kennzahlen der Mitfahrer für Fahrer (sie sehen keine Profile, nur das Nötigste)
create or replace function public.mitfahrer_kennzahlen() returns table (user_id uuid, zuverlaessigkeit int, punkte int, gefahren int)
language sql stable security definer set search_path = public as $$
  select u.user_id, public.zuverlaessigkeit(u.user_id), public.ranglisten_punkte(u.user_id),
         (select count(*)::int from public.buchung x where x.user_id = u.user_id and x.status = 'gefahren')
  from (
    select distinct b.user_id from public.buchung b join public.fahrt f on f.id = b.fahrt_id
    where public.ist_fahrer() and f.fahrer_id = auth.uid() and b.user_id is not null
  ) u;
$$;

-- ---------------------------------------------------------------------
-- Bestehende Funktionen: Regeln und Nachrichten pro Fahrer
-- ---------------------------------------------------------------------
create or replace function public.fahrt_fristen() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  select * into r from public.fahrer_regeln(new.fahrer_id);
  new.buchungsschluss := public.fahrt_abfahrt(new) - make_interval(mins => r.buchungsschluss_min);
  new.stornoschluss := public.fahrt_abfahrt(new) - make_interval(mins => r.stornoschluss_min);
  new.aktualisiert_am := now();
  return new;
end;
$$;

create or replace function public.plaetze_aktualisieren(p_fahrt uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  f public.fahrt;
  v_frei int;
  v_offen int;
  b record;
  i int := 0;
begin
  -- Aufruf durch Mitfahrer nur intern (aus anfrage_stellen/zurueckziehen), direkt nur durch Admin oder Fahrer der Fahrt
  if not public.ist_fahrer_von(p_fahrt) and coalesce(current_setting('mitfahr.intern', true), '') <> '1' then
    raise exception 'NICHT_ERLAUBT';
  end if;
  select * into f from public.fahrt where id = p_fahrt for update;
  if not found then return; end if;
  v_frei := public.freie_plaetze(p_fahrt);
  select count(*) into v_offen from public.buchung where fahrt_id = p_fahrt and status = 'ausstehend';

  if f.status = 'geplant' and now() < f.buchungsschluss then
    if v_frei = 0 then
      for b in select * from public.buchung where fahrt_id = p_fahrt and status = 'ausstehend' loop
        update public.buchung set status = 'warteliste' where id = b.id;
        perform public.benachrichtigen(b.user_id, 'Oh nein, voll', 'Die Fahrt ist inzwischen voll – du stehst jetzt auf der Warteliste.', p_fahrt);
      end loop;
    elsif v_frei > v_offen then
      for b in
        select bu.* from public.buchung bu where bu.fahrt_id = p_fahrt and bu.status = 'warteliste'
        order by public.ranglisten_punkte(bu.user_id) desc, bu.erstellt_am
        limit v_frei - v_offen
      loop
        update public.buchung set status = 'ausstehend', warteliste_position = null where id = b.id;
        perform public.benachrichtigen(b.user_id, 'Ein Platz ist frei geworden!', 'Du bist von der Warteliste nachgerückt – deine Anfrage liegt jetzt beim Fahrer.', p_fahrt);
        perform public.benachrichtigen(a, 'Nachgerückt', coalesce((select name from public.profil where id = b.user_id), 'Jemand') || ' ist von der Warteliste nachgerückt.', p_fahrt)
        from public.fahrt_empfaenger(p_fahrt) a;
      end loop;
    end if;
  end if;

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

create or replace function public.anfrage_stellen(
  p_fahrt uuid, p_ziel_typ text, p_zieladresse text, p_lat double precision, p_lng double precision,
  p_umweg_km numeric, p_umweg_min numeric, p_nachricht text, p_warteliste boolean
) returns public.buchung
language plpgsql security definer set search_path = public as $$
declare
  ich public.profil;
  f public.fahrt;
  r record;
  v_voll boolean;
  neu public.buchung;
begin
  select * into ich from public.profil where id = auth.uid();
  if ich.id is null or ich.status <> 'freigeschaltet' then raise exception 'NICHT_FREIGESCHALTET'; end if;
  if ich.profilbild_pfad is null or ich.heim_lat is null then raise exception 'PROFIL_UNVOLLSTAENDIG'; end if;
  select * into f from public.fahrt where id = p_fahrt for update;
  if not found then raise exception 'NICHT_GEFUNDEN'; end if;
  if f.fahrer_id = ich.id then raise exception 'NICHT_ERLAUBT'; end if; -- nicht bei sich selbst mitfahren
  if f.status <> 'geplant' then raise exception 'NICHT_BUCHBAR'; end if;
  if now() >= f.buchungsschluss then raise exception 'SCHLUSS'; end if;
  if exists (select 1 from public.buchung where fahrt_id = p_fahrt and user_id = ich.id and status in ('warteliste', 'ausstehend', 'angenommen')) then
    raise exception 'DOPPELT';
  end if;
  select * into r from public.fahrer_regeln(f.fahrer_id);
  if p_umweg_km > r.max_umweg_km then raise exception 'ZU_WEIT'; end if;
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
  from public.fahrt_empfaenger(p_fahrt) a;

  perform set_config('mitfahr.intern', '1', true);
  perform public.plaetze_aktualisieren(p_fahrt);
  perform set_config('mitfahr.intern', '', true);
  select * into neu from public.buchung where id = neu.id;
  return neu;
end;
$$;

create or replace function public.anfrage_aendern(
  p_buchung uuid, p_ziel_typ text, p_zieladresse text, p_lat double precision, p_lng double precision,
  p_umweg_km numeric, p_umweg_min numeric, p_nachricht text
) returns public.buchung
language plpgsql security definer set search_path = public as $$
declare
  b public.buchung;
  f public.fahrt;
  r record;
begin
  select * into b from public.buchung where id = p_buchung and user_id = auth.uid() for update;
  if not found then raise exception 'NICHT_GEFUNDEN'; end if;
  if b.status not in ('ausstehend', 'warteliste') then raise exception 'NICHT_ERLAUBT'; end if;
  select * into f from public.fahrt where id = b.fahrt_id;
  if f.status <> 'geplant' then raise exception 'NICHT_BUCHBAR'; end if;
  if now() >= f.buchungsschluss then raise exception 'SCHLUSS'; end if;
  select * into r from public.fahrer_regeln(f.fahrer_id);
  if p_umweg_km > r.max_umweg_km then raise exception 'ZU_WEIT'; end if;
  if p_ziel_typ not in ('bahnhof', 'heimadresse', 'andere') then raise exception 'NICHT_ERLAUBT'; end if;

  update public.buchung
  set ziel_typ = p_ziel_typ, zieladresse = left(p_zieladresse, 200), ziel_lat = p_lat, ziel_lng = p_lng,
      umweg_km = greatest(0, p_umweg_km), umweg_min = greatest(0, p_umweg_min),
      nachricht = nullif(left(p_nachricht, 300), ''), rueckfrage = null, geaendert_am = now()
  where id = b.id returning * into b;

  perform public.benachrichtigen(a, 'Anfrage geändert',
    coalesce((select name from public.profil where id = auth.uid()), 'Jemand') || ' hat die Anfrage für ' || to_char(f.datum, 'DD.MM.')
      || ' geändert (' || left(p_zieladresse, 60) || ').', f.id)
  from public.fahrt_empfaenger(f.id) a;
  return b;
end;
$$;

create or replace function public.zurueckziehen(p_buchung uuid) returns public.buchung
language plpgsql security definer set search_path = public as $$
declare
  b public.buchung;
  f public.fahrt;
  r record;
  v_min int;
  v_status text;
begin
  select * into b from public.buchung where id = p_buchung and user_id = auth.uid() for update;
  if not found then raise exception 'NICHT_GEFUNDEN'; end if;
  if b.status not in ('warteliste', 'ausstehend', 'angenommen') then raise exception 'NICHT_ERLAUBT'; end if;
  select * into f from public.fahrt where id = b.fahrt_id;
  if f.status <> 'geplant' or now() >= f.stornoschluss then raise exception 'SCHLUSS'; end if;
  select * into r from public.fahrer_regeln(f.fahrer_id);
  v_min := floor(extract(epoch from (public.fahrt_abfahrt(f) - now())) / 60);
  v_status := case when b.status in ('angenommen', 'ausstehend') and v_min < r.kurzfristig_grenze_min
                   then 'kurzfristig_abgesagt' else 'zurueckgezogen' end;
  update public.buchung
  set status = v_status, storniert_am = now(), storno_minuten_vor_abfahrt = v_min, bin_beim_auto_am = null, warteliste_position = null
  where id = b.id returning * into b;

  perform public.benachrichtigen(a,
    case when v_status = 'kurzfristig_abgesagt' then 'Kurzfristige Absage' else 'Mitfahrt zurückgezogen' end,
    coalesce((select name from public.profil where id = auth.uid()), 'Jemand') || ' hat zurückgezogen (' || v_min || ' Min. vor Abfahrt).', f.id)
  from public.fahrt_empfaenger(f.id) a;

  perform set_config('mitfahr.intern', '1', true);
  perform public.plaetze_aktualisieren(f.id);
  perform set_config('mitfahr.intern', '', true);
  return b;
end;
$$;

create or replace function public.fahrten_abschliessen() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.ist_admin() and not public.ist_fahrer() then raise exception 'NICHT_ERLAUBT'; end if;
  update public.buchung b set status = 'gefahren'
  from public.fahrt f where f.id = b.fahrt_id and f.status = 'geplant' and b.status = 'angenommen'
    and public.fahrt_abfahrt(f) < now() - interval '3 hours';
  update public.buchung b set status = 'abgelehnt', begruendung = 'Fahrt ist vorbei', warteliste_position = null
  from public.fahrt f where f.id = b.fahrt_id and f.status = 'geplant' and b.status in ('ausstehend', 'warteliste')
    and public.fahrt_abfahrt(f) < now() - interval '3 hours';
  update public.fahrt f set status = 'abgeschlossen',
    verbrauch_l_100km = coalesce(f.verbrauch_l_100km, r.verbrauch),
    spritpreis_eur = coalesce(f.spritpreis_eur, r.spritpreis),
    verschleiss_eur_km = coalesce(f.verschleiss_eur_km, r.verschleiss)
  from public.fahrt f2 cross join lateral public.fahrer_regeln(f2.fahrer_id) r
  where f2.id = f.id and f.status = 'geplant' and public.fahrt_abfahrt(f) < now() - interval '3 hours';
  update public.fahrt set status = 'verworfen' where status = 'vorgeschlagen' and datum < (now() at time zone 'Europe/Vienna')::date;
end;
$$;

create or replace function public.fahrt_bewerten(p_fahrt uuid, p_sterne int) returns void
language plpgsql security definer set search_path = public as $$
declare
  f public.fahrt;
  v_neu boolean;
  v_name text;
begin
  if auth.uid() is null or not public.ist_freigeschaltet() then
    raise exception 'NICHT_FREIGESCHALTET';
  end if;
  if p_sterne is null or p_sterne not between 4 and 5 then
    raise exception 'NICHT_ERLAUBT';
  end if;
  select * into f from public.fahrt where id = p_fahrt;
  if not found or f.status not in ('geplant', 'abgeschlossen') then
    raise exception 'NICHT_GEFUNDEN';
  end if;
  if not exists (select 1 from public.buchung b where b.fahrt_id = p_fahrt and b.user_id = auth.uid() and b.status in ('angenommen', 'gefahren')) then
    raise exception 'NICHT_ERLAUBT';
  end if;
  if now() < public.fahrt_abfahrt(f) or now() > public.fahrt_abfahrt(f) + interval '14 days' then
    raise exception 'NICHT_ERLAUBT';
  end if;

  v_neu := not exists (select 1 from public.fahrt_bewertung where fahrt_id = p_fahrt and user_id = auth.uid());
  insert into public.fahrt_bewertung (fahrt_id, user_id, sterne)
  values (p_fahrt, auth.uid(), p_sterne)
  on conflict (fahrt_id, user_id) do update set sterne = excluded.sterne, geaendert_am = now();

  if v_neu then
    select coalesce(name, 'Jemand') into v_name from public.profil where id = auth.uid();
    perform public.benachrichtigen(a, 'Neue Bewertung', v_name || ' hat die Fahrt vom ' || to_char(f.datum, 'DD.MM.') || ' mit ' || repeat('★', p_sterne) || ' bewertet.', p_fahrt)
    from public.fahrt_empfaenger(p_fahrt) a;
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Zugriffsregeln (RLS)
-- ---------------------------------------------------------------------
-- Fahrer: eigene Zeile; Admin alles; Freigeschaltete sehen aktive Fahrer (Route, Treffpunkt, Autos)
drop policy if exists fahrer_lesen on public.fahrer;
create policy fahrer_lesen on public.fahrer for select to authenticated
  using (user_id = auth.uid() or public.ist_admin() or (public.ist_freigeschaltet() and status = 'aktiv'));
drop policy if exists fahrer_anlegen on public.fahrer;
create policy fahrer_anlegen on public.fahrer for insert to authenticated
  with check ((user_id = auth.uid() and public.ist_freigeschaltet()) or public.ist_admin());
drop policy if exists fahrer_aendern on public.fahrer;
create policy fahrer_aendern on public.fahrer for update to authenticated
  using (user_id = auth.uid() or public.ist_admin()) with check (user_id = auth.uid() or public.ist_admin());
drop policy if exists fahrer_loeschen on public.fahrer;
create policy fahrer_loeschen on public.fahrer for delete to authenticated
  using (user_id = auth.uid() or public.ist_admin());

-- Fahrten: Fahrer sehen und verwalten ihre eigenen (alle Status)
drop policy if exists fahrt_lesen on public.fahrt;
create policy fahrt_lesen on public.fahrt for select to authenticated
  using (public.ist_admin() or fahrer_id = auth.uid() or (public.ist_freigeschaltet() and status in ('geplant', 'abgesagt', 'abgeschlossen')));
drop policy if exists fahrt_fahrer on public.fahrt;
create policy fahrt_fahrer on public.fahrt for all to authenticated
  using (public.ist_fahrer() and fahrer_id = auth.uid())
  with check (public.ist_fahrer() and fahrer_id = auth.uid());

-- Buchungen: Fahrer lesen und entscheiden die Anfragen ihrer Fahrten
drop policy if exists buchung_fahrer on public.buchung;
create policy buchung_fahrer on public.buchung for all to authenticated
  using (public.ist_fahrer_von(fahrt_id)) with check (public.ist_fahrer_von(fahrt_id));

-- Benachrichtigungen: auch Fahrer dürfen Mitfahrer benachrichtigen
drop policy if exists benachrichtigung_admin on public.benachrichtigung;
create policy benachrichtigung_admin on public.benachrichtigung for insert to authenticated
  with check (public.ist_admin() or public.ist_fahrer());

-- Fahrt-Bewertungen: Fahrer sehen die ihrer Fahrten
drop policy if exists fahrt_bewertung_lesen on public.fahrt_bewertung;
create policy fahrt_bewertung_lesen on public.fahrt_bewertung for select to authenticated
  using (user_id = auth.uid() or public.ist_fahrer_von(fahrt_id));

-- ---------------------------------------------------------------------
-- Rechte
-- ---------------------------------------------------------------------
revoke all on public.fahrer from anon;
grant select, insert, update, delete on public.fahrer to authenticated;
grant all on public.fahrer to service_role;

revoke execute on function public.ist_fahrer() from public, anon;
revoke execute on function public.ist_fahrer_von(uuid) from public, anon;
revoke execute on function public.fahrt_empfaenger(uuid) from public, anon, authenticated;
revoke execute on function public.fahrer_regeln(uuid) from public, anon, authenticated;
revoke execute on function public.fahrer_schutz() from public, anon, authenticated;
revoke execute on function public.mitfahrer_kennzahlen() from public, anon;
grant execute on function public.ist_fahrer() to authenticated;
grant execute on function public.ist_fahrer_von(uuid) to authenticated;
grant execute on function public.mitfahrer_kennzahlen() to authenticated;
grant execute on all functions in schema public to service_role;

do $$
begin
  begin alter publication supabase_realtime add table public.fahrer; exception when others then null; end;
end $$;
