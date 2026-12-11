-- Optional: tägliche Hintergrund-Jobs mit pg_cron (Supabase → Database → Extensions → pg_cron aktivieren).
-- Die App erledigt das auch selbst, sobald du die Fahrer-Ansicht öffnest – das hier ist das Sicherheitsnetz.

-- Vergangene Fahrten abschließen (angenommene Mitfahrten zählen automatisch als „gefahren“)
select cron.schedule('mitfahr-abschliessen', '0 * * * *', $$ select public.fahrten_abschliessen(); $$);

-- Genaue Adressen nach 12 Monaten löschen
select cron.schedule('mitfahr-adressen', '30 3 * * *', $$ select public.adressen_bereinigen(); $$);

-- Stundenplan täglich aus WebUntis neu laden (braucht zusätzlich die Extension pg_net).
-- <PROJEKT> und <SERVICE_ROLE_KEY> ersetzen (Project Settings → API). Den Schlüssel nie ins Repository!
-- select cron.schedule('mitfahr-stundenplan', '15 5 * * *', $$
--   select net.http_post(
--     url := 'https://<PROJEKT>.supabase.co/functions/v1/stundenplan-import',
--     headers := jsonb_build_object('Authorization', 'Bearer <SERVICE_ROLE_KEY>', 'Content-Type', 'application/json'),
--     body := '{}'::jsonb
--   );
-- $$);
