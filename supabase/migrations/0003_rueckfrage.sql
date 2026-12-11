-- Mitfahr-App: Rückfrage des Fahrers zu einer Anfrage
-- Der Fahrer kann zu einer offenen Anfrage (oder Wartelisten-Eintrag) eine Nachricht
-- schreiben, z. B. „Geht auch der Bahnhof statt deiner Heimadresse?“. Der Mitfahrer
-- sieht sie in der App und kann seine Anfrage daraufhin ändern.
-- Kann gefahrlos mehrfach ausgeführt werden.

alter table public.buchung add column if not exists rueckfrage text check (length(rueckfrage) <= 300);
alter table public.buchung add column if not exists rueckfrage_am timestamptz;
alter table public.buchung add column if not exists geaendert_am timestamptz;

-- Mitfahrer ändert die eigene offene Anfrage (Ziel, Umweg, Nachricht)
create or replace function public.anfrage_aendern(
  p_buchung uuid, p_ziel_typ text, p_zieladresse text, p_lat double precision, p_lng double precision,
  p_umweg_km numeric, p_umweg_min numeric, p_nachricht text
) returns public.buchung
language plpgsql security definer set search_path = public as $$
declare
  b public.buchung;
  f public.fahrt;
  e public.einstellungen;
begin
  select * into b from public.buchung where id = p_buchung and user_id = auth.uid() for update;
  if not found then raise exception 'NICHT_GEFUNDEN'; end if;
  if b.status not in ('ausstehend', 'warteliste') then raise exception 'NICHT_ERLAUBT'; end if;
  select * into f from public.fahrt where id = b.fahrt_id;
  if f.status <> 'geplant' then raise exception 'NICHT_BUCHBAR'; end if;
  if now() >= f.buchungsschluss then raise exception 'SCHLUSS'; end if;
  select * into e from public.einstellungen where id = 1;
  if p_umweg_km > e.max_umweg_km then raise exception 'ZU_WEIT'; end if;
  if p_ziel_typ not in ('bahnhof', 'heimadresse', 'andere') then raise exception 'NICHT_ERLAUBT'; end if;

  update public.buchung
  set ziel_typ = p_ziel_typ, zieladresse = left(p_zieladresse, 200), ziel_lat = p_lat, ziel_lng = p_lng,
      umweg_km = greatest(0, p_umweg_km), umweg_min = greatest(0, p_umweg_min),
      nachricht = nullif(left(p_nachricht, 300), ''), rueckfrage = null, geaendert_am = now()
  where id = b.id returning * into b;

  perform public.benachrichtigen(a, 'Anfrage geändert',
    coalesce((select name from public.profil where id = auth.uid()), 'Jemand') || ' hat die Anfrage für ' || to_char(f.datum, 'DD.MM.')
      || ' geändert (' || left(p_zieladresse, 60) || ').', f.id)
  from public.admin_ids() a;
  return b;
end;
$$;

revoke execute on function public.anfrage_aendern(uuid, text, text, double precision, double precision, numeric, numeric, text) from anon;
grant execute on function public.anfrage_aendern(uuid, text, text, double precision, double precision, numeric, numeric, text) to authenticated, service_role;
