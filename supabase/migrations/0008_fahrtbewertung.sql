-- Mitfahr-App: Mitfahrer bewerten die Autofahrt (4 oder 5 Sterne)
-- Bewerten darf nur, wer bei der Fahrt angenommen war bzw. mitgefahren ist, frühestens bei
-- Abfahrt und höchstens 14 Tage danach. Kann gefahrlos mehrfach ausgeführt werden.

create table if not exists public.fahrt_bewertung (
  fahrt_id uuid not null references public.fahrt on delete cascade,
  user_id uuid not null references public.profil on delete cascade,
  sterne int not null check (sterne between 4 and 5),
  erstellt_am timestamptz not null default now(),
  geaendert_am timestamptz not null default now(),
  primary key (fahrt_id, user_id)
);
alter table public.fahrt_bewertung enable row level security;

-- lesen: eigene Bewertungen; der Fahrer alle. Schreiben nur über fahrt_bewerten().
drop policy if exists fahrt_bewertung_lesen on public.fahrt_bewertung;
create policy fahrt_bewertung_lesen on public.fahrt_bewertung for select to authenticated
  using (user_id = auth.uid() or public.ist_admin());
revoke all on public.fahrt_bewertung from anon, authenticated;
grant select on public.fahrt_bewertung to authenticated;
grant all on public.fahrt_bewertung to service_role;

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
    from public.admin_ids() a;
  end if;
end;
$$;
revoke execute on function public.fahrt_bewerten(uuid, int) from public, anon;
grant execute on function public.fahrt_bewerten(uuid, int) to authenticated;
