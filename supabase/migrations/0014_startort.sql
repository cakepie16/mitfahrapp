-- Mitfahr-App: Woanders losfahren
-- Eine Fahrt kann an einem anderen Ort starten als an der Schule (z. B. Sporthalle, Bahnhof).
-- Leer = Start an der Schuladresse aus den Einstellungen (wie bisher). Nur Ergänzungen –
-- bestehende Daten bleiben unverändert. Kann gefahrlos mehrfach ausgeführt werden.

alter table public.fahrt add column if not exists start_adresse text check (char_length(start_adresse) <= 200);
alter table public.fahrt add column if not exists start_lat double precision;
alter table public.fahrt add column if not exists start_lng double precision;
