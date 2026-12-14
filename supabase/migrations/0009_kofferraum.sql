-- Mitfahr-App: Kofferraum (nur ein Scherz!) – die Person behält ihren echten Sitzplatz und wird
-- im Sitzplan nur zum Spaß im Kofferraum gezeigt. Kann gefahrlos mehrfach ausgeführt werden.
alter table public.buchung add column if not exists kofferraum boolean not null default false;

-- Mitfahrer sehen den Scherz bei den anderen auch
drop function if exists public.fahrt_teilnehmer();
create function public.fahrt_teilnehmer() returns table (
  id uuid, fahrt_id uuid, user_id uuid, status text, sitzplatz text, warteliste_position int,
  ziel_lat double precision, ziel_lng double precision, bin_beim_auto_am timestamptz, erstellt_am timestamptz, entschieden_am timestamptz,
  kofferraum boolean
)
language sql stable security definer set search_path = public as $$
  select b.id, b.fahrt_id, b.user_id, b.status, b.sitzplatz, null::int,
         case when b.status in ('angenommen', 'gefahren') then b.ziel_lat end,
         case when b.status in ('angenommen', 'gefahren') then b.ziel_lng end,
         b.bin_beim_auto_am, b.erstellt_am, b.entschieden_am, b.kofferraum
  from public.buchung b join public.fahrt f on f.id = b.fahrt_id
  where public.ist_freigeschaltet()
    and f.status in ('geplant', 'abgesagt', 'abgeschlossen')
    and f.datum >= (now() at time zone 'Europe/Vienna')::date - 1
    and b.status in ('warteliste', 'ausstehend', 'angenommen', 'gefahren');
$$;
revoke execute on function public.fahrt_teilnehmer() from public, anon;
grant execute on function public.fahrt_teilnehmer() to authenticated;
