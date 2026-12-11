-- Mitfahr-App: Wegpunkte für die normale Strecke des Fahrers
-- Liste von Orten ({"label": …, "lat": …, "lng": …}) in Fahrtrichtung, über die die
-- normale Strecke Schule → Zuhause führt. Kann gefahrlos mehrfach ausgeführt werden.

alter table public.einstellungen add column if not exists wegpunkte jsonb not null default '[]'::jsonb;
