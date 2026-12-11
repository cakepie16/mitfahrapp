-- Mitfahr-App: genauere Koordinaten für den Bahnhof Marchtrenk (Park-and-Ride-Parkplatz)
-- Die ursprünglichen Standardwerte lagen gut einen Kilometer daneben. Nur ändern, wenn
-- noch die alten Standardwerte eingetragen sind. Kann gefahrlos mehrfach ausgeführt werden.

alter table public.einstellungen alter column standard_ziel_lat set default 48.2000;
alter table public.einstellungen alter column standard_ziel_lng set default 14.0970;

update public.einstellungen
set standard_ziel_lat = 48.2000, standard_ziel_lng = 14.0970
where standard_ziel = 'Bahnhof Marchtrenk' and standard_ziel_lat = 48.1909 and standard_ziel_lng = 14.1127;
