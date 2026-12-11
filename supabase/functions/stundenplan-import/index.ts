// Edge Function „stundenplan-import“: lädt die WebUntis-iCal-Abos (ich + Bruder) und speichert
// pro Schultag das Unterrichtsende. Aufruf durch den Admin (App) oder täglich per pg_cron (Service Role).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { cors, json } from '../_shared/cors.ts';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const db = createClient(URL_, SERVICE);

// --- gleicher Parser wie src/lib/ical.ts ---
function wienerZeit(d: Date) {
  const t = new Intl.DateTimeFormat('de-AT', { timeZone: 'Europe/Vienna', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d);
  const g = (x: string) => t.find((p) => p.type === x)!.value;
  return { datum: `${g('year')}-${g('month')}-${g('day')}`, zeit: `${g('hour')}:${g('minute')}` };
}
function parse(text: string) {
  const zeilen = text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  const termine: { start: { datum: string; zeit: string }; ende: { datum: string; zeit: string }; abgesagt: boolean }[] = [];
  let a: Record<string, string> | null = null;
  const zeitpunkt = (wert: string) => {
    const m = wert.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/);
    if (!m) return null;
    const [, y, mo, d, h, mi, , z] = m;
    // ohne Z: Ortszeit (TZID=Europe/Vienna) – direkt übernehmen
    return z ? wienerZeit(new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi))) : { datum: `${y}-${mo}-${d}`, zeit: `${h}:${mi}` };
  };
  for (const z of zeilen) {
    if (z === 'BEGIN:VEVENT') a = {};
    else if (z === 'END:VEVENT') {
      if (a?.DTSTART && a.DTEND) {
        const s = zeitpunkt(a.DTSTART);
        const e = zeitpunkt(a.DTEND);
        const abgesagt = a.STATUS?.toUpperCase() === 'CANCELLED' || /entf(a|ä)ll|cancel/i.test(a.SUMMARY ?? '');
        if (s && e) termine.push({ start: s, ende: e, abgesagt });
      }
      a = null;
    } else if (a) {
      const i = z.indexOf(':');
      if (i > 0) a[z.slice(0, i).split(';')[0]] = z.slice(i + 1).trim();
    }
  }
  return termine;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  // Berechtigung: Service Role (Cron) oder angemeldeter Admin
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer /, '');
  if (token !== SERVICE) {
    const { data } = await createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: `Bearer ${token}` } } }).rpc('ist_admin');
    if (data !== true) return json({ fehler: 'Nur für den Admin' }, 403);
  }
  const { data: quellen } = await db.from('stundenplan_quelle').select('*');
  const meldungen: string[] = [];
  for (const q of quellen ?? []) {
    if (!q.ical_url) continue;
    try {
      const r = await fetch(q.ical_url, { headers: { Accept: 'text/calendar' } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const termine = parse(await r.text());
      if (!termine.length) throw new Error('keine Termine gefunden');
      const ende = new Map<string, string>();
      for (const t of termine) if (!t.abgesagt && (!ende.has(t.ende.datum) || t.ende.zeit > ende.get(t.ende.datum)!)) ende.set(t.ende.datum, t.ende.zeit);
      const tage = termine.map((t) => t.start.datum).sort();
      await db.from('stundenplan_tag').delete().eq('person', q.person);
      const zeilen = [...ende.entries()].map(([datum, unterrichtsende]) => ({ person: q.person, datum, unterrichtsende }));
      if (zeilen.length) await db.from('stundenplan_tag').insert(zeilen);
      await db.from('stundenplan_quelle').update({ zuletzt_importiert: new Date().toISOString(), import_von: tage[0], import_bis: tage[tage.length - 1] }).eq('person', q.person);
      meldungen.push(`${q.person === 'ich' ? 'Dein Stundenplan' : 'Bruder'}: ${zeilen.length} Schultage`);
    } catch (e) {
      meldungen.push(`${q.person}: Fehler (${e instanceof Error ? e.message : e})`);
    }
  }
  return json({ meldung: meldungen.length ? meldungen.join(' · ') : 'Kein iCal-Link eingetragen' });
});
