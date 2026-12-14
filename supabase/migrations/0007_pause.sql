-- Mitfahr-App: Pause (z. B. Ferien) – in dieser Zeit schlägt die App keine Fahrten vor
alter table public.einstellungen add column if not exists pause_von date;
alter table public.einstellungen add column if not exists pause_bis date;
alter table public.einstellungen drop constraint if exists pause_reihenfolge;
alter table public.einstellungen add constraint pause_reihenfolge check (pause_bis is null or pause_von is null or pause_bis >= pause_von);
