-- Mitfahr-App: Sicherheit
-- 1. Interne Funktionen sind nicht mehr öffentlich aufrufbar (vorher konnte jeder mit dem
--    öffentlichen Schlüssel z. B. Benachrichtigungen verschicken oder Admin-IDs lesen).
-- 2. Konten nur noch über Google – Registrierungen per E-Mail/Passwort oder anonym werden
--    von der Datenbank abgelehnt (Schutz gegen Bot-Registrierungen).
-- 3. Admin-Rechte hängen an deinem Google-Konto: richtige E-Mail UND dein Benutzerkonto
--    UND Rolle „admin“ – eine gleichlautende E-Mail allein reicht nicht.
-- 4. Missbrauchsbremse: höchstens 20 neue Anfragen pro Person und Tag.
-- Kann gefahrlos mehrfach ausgeführt werden.

-- ---------------------------------------------------------------------
-- 1. Funktionen: erst alles sperren, dann gezielt freigeben
-- ---------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
grant execute on all functions in schema public to service_role;

-- in Sicherheitsregeln (RLS) verwendet – müssen für angemeldete Nutzer aufrufbar sein
grant execute on function public.ist_admin() to authenticated;
grant execute on function public.ist_freigeschaltet() to authenticated;
grant execute on function public.fahrt_abfahrt(public.fahrt) to authenticated;
grant execute on function public.freie_plaetze(uuid) to authenticated;

-- Aktionen der App (prüfen selbst, wer sie aufrufen darf)
grant execute on function public.plaetze_aktualisieren(uuid) to authenticated;
grant execute on function public.anfrage_stellen(uuid, text, text, double precision, double precision, numeric, numeric, text, boolean) to authenticated;
grant execute on function public.anfrage_aendern(uuid, text, text, double precision, double precision, numeric, numeric, text) to authenticated;
grant execute on function public.zurueckziehen(uuid) to authenticated;
grant execute on function public.bin_beim_auto(uuid, boolean) to authenticated;
grant execute on function public.fahrt_teilnehmer() to authenticated;
grant execute on function public.personen() to authenticated;
grant execute on function public.profil_status_setzen(uuid, text) to authenticated;
grant execute on function public.konto_loeschen() to authenticated;
grant execute on function public.admin_user_loeschen(uuid) to authenticated;
grant execute on function public.adressen_bereinigen() to authenticated;
grant execute on function public.fahrten_abschliessen() to authenticated;

-- ---------------------------------------------------------------------
-- 2. + 3. Nur Google-Konten; Admin nur mit bestätigtem Google-Konto
-- ---------------------------------------------------------------------
create or replace function public.neues_konto() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_google boolean := coalesce(new.raw_app_meta_data ->> 'provider', '') = 'google'
                      or coalesce(new.raw_app_meta_data -> 'providers', '[]'::jsonb) ? 'google';
  v_admin boolean;
begin
  if not v_google or coalesce(new.is_anonymous, false) then
    raise exception 'NUR_GOOGLE: Anmeldung ist nur mit Google möglich';
  end if;
  v_admin := new.email_confirmed_at is not null
             and exists (select 1 from public.admin_config where lower(email) = lower(new.email))
             and not exists (select 1 from public.profil where rolle = 'admin');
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

-- Admin = dein Benutzerkonto (auth.uid) mit Rolle „admin“ UND die E-Mail im Anmelde-Token
-- passt zur hinterlegten Admin-E-Mail.
create or replace function public.ist_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.profil p
    join public.admin_config a on lower(a.email) = lower(p.email)
    where p.id = auth.uid()
      and p.rolle = 'admin'
      and lower(p.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;
grant execute on function public.ist_admin() to authenticated;

-- ---------------------------------------------------------------------
-- 4. Missbrauchsbremse für Anfragen
-- ---------------------------------------------------------------------
create or replace function public.anfragen_bremse() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.ist_admin()
     and (select count(*) from public.buchung where user_id = new.user_id and erstellt_am > now() - interval '1 day') >= 20 then
    raise exception 'ZU_VIELE: Zu viele Anfragen – bitte morgen wieder';
  end if;
  return new;
end;
$$;
drop trigger if exists anfragen_bremse on public.buchung;
create trigger anfragen_bremse before insert on public.buchung for each row execute function public.anfragen_bremse();
