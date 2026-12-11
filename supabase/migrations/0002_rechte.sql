-- Mitfahr-App: Zugriffsrechte für die Data API
-- Neue Supabase-Projekte geben neue Tabellen nicht mehr automatisch für die
-- Data API frei. Ohne diese Rechte meldet die App „permission denied for table …“.
-- Was ein Konto wirklich sehen/ändern darf, regeln weiterhin die RLS-Policies
-- aus 0001_schema.sql. Kann gefahrlos mehrfach ausgeführt werden.

grant usage on schema public to anon, authenticated, service_role;

-- Tabellen der App (admin_config und routing_cache bleiben gesperrt)
grant select, insert, update, delete on
  public.profil,
  public.bewertung,
  public.einstellungen,
  public.stundenplan,
  public.stundenplan_tag,
  public.stundenplan_quelle,
  public.fahrt,
  public.buchung,
  public.benachrichtigung
to authenticated;

-- Edge Functions (Server) dürfen alles
grant all on all tables in schema public to service_role;
grant all on all functions in schema public to service_role;

-- Hilfsfunktionen, die in RLS-Policies verwendet werden
grant execute on function public.ist_admin() to authenticated;
grant execute on function public.ist_freigeschaltet() to authenticated;
grant execute on function public.fahrt_abfahrt(public.fahrt) to authenticated;
grant execute on function public.freie_plaetze(uuid) to authenticated;

-- Aktionen der App (RPC)
grant execute on function public.plaetze_aktualisieren(uuid) to authenticated;
grant execute on function public.anfrage_stellen(uuid, text, text, double precision, double precision, numeric, numeric, text, boolean) to authenticated;
grant execute on function public.zurueckziehen(uuid) to authenticated;
grant execute on function public.bin_beim_auto(uuid, boolean) to authenticated;
grant execute on function public.fahrt_teilnehmer() to authenticated;
grant execute on function public.personen() to authenticated;
grant execute on function public.profil_status_setzen(uuid, text) to authenticated;
grant execute on function public.konto_loeschen() to authenticated;
grant execute on function public.admin_user_loeschen(uuid) to authenticated;
grant execute on function public.adressen_bereinigen() to authenticated;
grant execute on function public.fahrten_abschliessen() to authenticated;
