-- Mitfahr-App: genauere Koordinaten für den Bahnhof Marchtrenk (Westbahnstraße 5)
-- Die ursprünglichen Standardwerte lagen gut einen Kilometer daneben. Nur ändern, wenn
-- noch die alten Standardwerte eingetragen sind. Kann gefahrlos mehrfach ausgeführt werden.

alter table public.einstellungen alter column standard_ziel_lat set default 48.19922;
alter table public.einstellungen alter column standard_ziel_lng set default 14.09536;

update public.einstellungen
set standard_ziel_lat = 48.19922, standard_ziel_lng = 14.09536
where standard_ziel = 'Bahnhof Marchtrenk'
  and ((standard_ziel_lat = 48.1909 and standard_ziel_lng = 14.1127) or (standard_ziel_lat = 48.2000 and standard_ziel_lng = 14.0970));

-- schon gestellte Anfragen zum alten (falschen) Bahnhofspunkt mitkorrigieren
update public.buchung
set ziel_lat = 48.19922, ziel_lng = 14.09536
where abs(ziel_lat - 48.1909) < 0.0005 and abs(ziel_lng - 14.1127) < 0.0005;
