// Edge Function „routing“: OpenRouteService mit geheimem Schlüssel + Zwischenspeicher in der Datenbank.
// Secret setzen: supabase secrets set ORS_API_KEY=...
import { createClient } from 'npm:@supabase/supabase-js@2';
import { cors, json } from '../_shared/cors.ts';

const ORS = 'https://api.openrouteservice.org';
const KEY = Deno.env.get('ORS_API_KEY') ?? '';
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const TAGE_GUELTIG = 30;

type P = { lat: number; lng: number };
const key = (art: string, x: unknown) => `${art}:${JSON.stringify(x)}`;

async function gecacht<T>(schluessel: string, laden: () => Promise<T>): Promise<T> {
  const { data } = await admin.from('routing_cache').select('wert, erstellt_am').eq('schluessel', schluessel).maybeSingle();
  if (data && Date.now() - new Date(data.erstellt_am).getTime() < TAGE_GUELTIG * 86400000) return data.wert as T;
  const wert = await laden();
  await admin.from('routing_cache').upsert({ schluessel, wert, erstellt_am: new Date().toISOString() });
  return wert;
}

async function ors(pfad: string, body?: unknown) {
  const r = await fetch(`${ORS}${pfad}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: KEY, 'Content-Type': 'application/json', Accept: 'application/json, application/geo+json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw new Error(`OpenRouteService ${r.status}: ${await r.text()}`);
  return r.json();
}

const rund = (p: P[]) => p.map((x) => ({ lat: Math.round(x.lat * 1e5) / 1e5, lng: Math.round(x.lng * 1e5) / 1e5 }));

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (!KEY) return json({ fehler: 'ORS_API_KEY fehlt' }, 500);
  // Nur angemeldete Nutzer (verify_jwt ist standardmäßig an)
  try {
    const body = await req.json();
    if (body.aktion === 'route') {
      const punkte = rund(body.punkte as P[]);
      if (punkte.length < 2 || punkte.length > 8) return json({ fehler: 'Ungültige Punkte' }, 400);
      return json(
        await gecacht(key('route', punkte), async () => {
          const j = await ors('/v2/directions/driving-car/geojson', { coordinates: punkte.map((p) => [p.lng, p.lat]) });
          const f = j.features[0];
          return {
            km: f.properties.summary.distance / 1000,
            min: f.properties.summary.duration / 60,
            geometrie: f.geometry.coordinates.map((c: number[]) => [c[1], c[0]]),
            legs: f.properties.segments.map((s: { distance: number; duration: number }) => ({ km: s.distance / 1000, min: s.duration / 60 })),
          };
        }),
      );
    }
    if (body.aktion === 'matrix') {
      const punkte = rund(body.punkte as P[]);
      if (punkte.length < 2 || punkte.length > 8) return json({ fehler: 'Ungültige Punkte' }, 400);
      return json(
        await gecacht(key('matrix', punkte), async () => {
          const j = await ors('/v2/matrix/driving-car', { locations: punkte.map((p) => [p.lng, p.lat]), metrics: ['distance', 'duration'], units: 'km' });
          return { km: j.distances, min: j.durations.map((r: number[]) => r.map((s) => s / 60)) };
        }),
      );
    }
    if (body.aktion === 'suche') {
      const text = String(body.text ?? '').trim().slice(0, 120);
      if (text.length < 3) return json([]);
      const nahe = body.nahe as P | null;
      return json(
        await gecacht(key('suche', [text.toLowerCase(), nahe ? rund([nahe]) : null]), async () => {
          const q = new URLSearchParams({ api_key: KEY, text, 'boundary.country': 'AT,DE', size: '6', lang: 'de' });
          if (nahe) {
            q.set('focus.point.lat', String(nahe.lat));
            q.set('focus.point.lon', String(nahe.lng));
          }
          const r = await fetch(`${ORS}/geocode/autocomplete?${q}`);
          if (!r.ok) throw new Error(`Geocoding ${r.status}`);
          const j = await r.json();
          return j.features.map((f: { properties: { label: string }; geometry: { coordinates: number[] } }) => ({
            label: f.properties.label.replace(/, (Österreich|Austria|Deutschland|Germany)$/, ''),
            lat: f.geometry.coordinates[1],
            lng: f.geometry.coordinates[0],
          }));
        }),
      );
    }
    return json({ fehler: 'Unbekannte Aktion' }, 400);
  } catch (e) {
    console.error(e);
    return json({ fehler: String(e instanceof Error ? e.message : e) }, 502);
  }
});
