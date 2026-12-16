-- Mitfahr-App: Sicherung aller Daten (nur lesen, ändert nichts).
-- Ergebnis: eine Zeile pro Tabelle mit allen Zeilen als JSON. Danach rechts über der Tabelle
-- auf „Export“ → „Download CSV“ klicken und die Datei gut aufheben.
select 'public.' || c.relname as tabelle,
       (select count(*) from json_array_elements(x.daten::json)) as zeilen,
       x.daten
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
cross join lateral (
  select (xpath('/row/j/text()', query_to_xml(format('select coalesce(json_agg(t), ''[]'')::text as j from public.%I t', c.relname), false, true, '')))[1]::text as daten
) x
where n.nspname = 'public' and c.relkind = 'r'
union all
select 'auth.users', count(*), coalesce(json_agg(json_build_object('id', id, 'email', email, 'created_at', created_at, 'last_sign_in_at', last_sign_in_at, 'raw_app_meta_data', raw_app_meta_data, 'raw_user_meta_data', raw_user_meta_data)), '[]')::text
from auth.users
union all
select 'storage.objects', count(*), coalesce(json_agg(json_build_object('bucket_id', bucket_id, 'name', name, 'owner', owner, 'created_at', created_at)), '[]')::text
from storage.objects
order by 1;
