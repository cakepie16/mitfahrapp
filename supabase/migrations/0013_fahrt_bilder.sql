-- Mitfahr-App: Fotos von der Fahrt
-- Jeder Mitfahrer kann pro Fahrt ein Foto hochladen (ein neues ersetzt das alte). Sehen können es
-- alle, die bei der Fahrt dabei waren, der Fahrer und der Admin. Die Bilddatei liegt im privaten
-- Bucket „bilder“ unter <user-id>/fahrten/. Kann gefahrlos mehrfach ausgeführt werden.

create table if not exists public.fahrt_bild (
  fahrt_id uuid not null references public.fahrt on delete cascade,
  user_id uuid not null references public.profil on delete cascade,
  pfad text not null check (char_length(pfad) <= 200),
  erstellt_am timestamptz not null default now(),
  primary key (fahrt_id, user_id)
);
alter table public.fahrt_bild enable row level security;

-- War der angemeldete Nutzer bei dieser Fahrt als Mitfahrer dabei?
create or replace function public.war_dabei(p_fahrt uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.buchung b
    where b.fahrt_id = p_fahrt and b.user_id = auth.uid() and b.status in ('angenommen', 'gefahren')
  );
$$;

drop policy if exists fahrt_bild_lesen on public.fahrt_bild;
create policy fahrt_bild_lesen on public.fahrt_bild for select to authenticated
  using (user_id = auth.uid() or public.ist_fahrer_von(fahrt_id) or public.war_dabei(fahrt_id));
drop policy if exists fahrt_bild_loeschen on public.fahrt_bild;
create policy fahrt_bild_loeschen on public.fahrt_bild for delete to authenticated
  using (user_id = auth.uid() or public.ist_admin());

-- Foto setzen: nur Mitfahrer der Fahrt, ab 30 Min vor Abfahrt bis 30 Tage danach.
-- Gibt den Pfad des alten Fotos zurück (zum Löschen der alten Datei) oder null.
create or replace function public.fahrt_bild_setzen(p_fahrt uuid, p_pfad text) returns text
language plpgsql security definer set search_path = public as $$
declare
  f public.fahrt;
  v_alt text;
  v_name text;
begin
  if auth.uid() is null or not public.ist_freigeschaltet() then raise exception 'NICHT_FREIGESCHALTET'; end if;
  if p_pfad is null or p_pfad not like auth.uid()::text || '/fahrten/%' or char_length(p_pfad) > 200 then raise exception 'NICHT_ERLAUBT'; end if;
  select * into f from public.fahrt where id = p_fahrt;
  if not found or f.status not in ('geplant', 'abgeschlossen') then raise exception 'NICHT_GEFUNDEN'; end if;
  if not public.war_dabei(p_fahrt) then raise exception 'NICHT_ERLAUBT'; end if;
  if now() < public.fahrt_abfahrt(f) - interval '30 minutes' or now() > public.fahrt_abfahrt(f) + interval '30 days' then
    raise exception 'NICHT_ERLAUBT';
  end if;

  select pfad into v_alt from public.fahrt_bild where fahrt_id = p_fahrt and user_id = auth.uid();
  insert into public.fahrt_bild (fahrt_id, user_id, pfad) values (p_fahrt, auth.uid(), p_pfad)
  on conflict (fahrt_id, user_id) do update set pfad = excluded.pfad, erstellt_am = now();

  if v_alt is null then
    select coalesce(name, 'Jemand') into v_name from public.profil where id = auth.uid();
    perform public.benachrichtigen(a, 'Neues Foto', v_name || ' hat ein Foto von der Fahrt am ' || to_char(f.datum, 'DD.MM.') || ' hochgeladen.', p_fahrt)
    from public.fahrt_empfaenger(p_fahrt) a;
  end if;
  return v_alt;
end;
$$;

revoke all on public.fahrt_bild from anon;
grant select, delete on public.fahrt_bild to authenticated;
grant all on public.fahrt_bild to service_role;
revoke execute on function public.war_dabei(uuid) from public, anon;
revoke execute on function public.fahrt_bild_setzen(uuid, text) from public, anon;
grant execute on function public.war_dabei(uuid) to authenticated;
grant execute on function public.fahrt_bild_setzen(uuid, text) to authenticated;
grant execute on all functions in schema public to service_role;

do $$
begin
  begin alter publication supabase_realtime add table public.fahrt_bild; exception when others then null; end;
end $$;
