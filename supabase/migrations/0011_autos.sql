-- Mitfahr-App: mehrere Autos – Liste in den Einstellungen, Standardauto, Auto pro Fahrt
-- Fahrten ohne Auto (auto_id leer) fahren mit dem Standardauto. Kann gefahrlos mehrfach ausgeführt werden.
alter table public.einstellungen add column if not exists autos jsonb not null default '[]'::jsonb;
alter table public.einstellungen add column if not exists standard_auto_id text;
alter table public.einstellungen drop constraint if exists autos_liste;
alter table public.einstellungen add constraint autos_liste check (jsonb_typeof(autos) = 'array' and jsonb_array_length(autos) <= 5);

alter table public.fahrt add column if not exists auto_id text;
