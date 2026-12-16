-- Mitfahr-App: Auto – Sitzanzahl (2 bis 7 Sitze mit Fahrer, Standard 5), Modell und Farbe
-- Kann gefahrlos mehrfach ausgeführt werden.

-- Modell und Lackfarbe (beides freiwillig; ohne Farbe ist das Auto silbergrau)
alter table public.einstellungen add column if not exists auto_modell text;
alter table public.einstellungen add column if not exists auto_farbe text;
alter table public.einstellungen drop constraint if exists auto_modell_laenge;
alter table public.einstellungen add constraint auto_modell_laenge check (auto_modell is null or char_length(auto_modell) <= 40);
alter table public.einstellungen drop constraint if exists auto_farbe_format;
alter table public.einstellungen add constraint auto_farbe_format check (auto_farbe is null or auto_farbe ~ '^#[0-9a-fA-F]{6}$');

-- Plätze für Mitfahrer (Sitze ohne Fahrer): 1 bis 6, Standard 4 (= 5-Sitzer)
alter table public.einstellungen drop constraint if exists plaetze_bereich;
alter table public.einstellungen add constraint plaetze_bereich check (plaetze_gesamt between 1 and 6);
alter table public.fahrt drop constraint if exists plaetze_bereich;
alter table public.fahrt add constraint plaetze_bereich check (plaetze_gesamt between 1 and 6);

-- Sitzplätze der dritten Reihe erlauben
do $$
declare c text;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.buchung'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%sitzplatz%'
  loop
    execute format('alter table public.buchung drop constraint %I', c);
  end loop;
end $$;
alter table public.buchung add constraint buchung_sitzplatz_check
  check (sitzplatz in ('beifahrer', 'hinten_links', 'hinten_mitte', 'hinten_rechts', 'dritte_links', 'dritte_rechts'));
