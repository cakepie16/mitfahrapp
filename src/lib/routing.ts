// Routing, Distanzen und Adresssuche.
// Reihenfolge: Supabase Edge Function (OpenRouteService, Schlüssel geheim) → öffentliche
// Dienste (OSRM + Photon, ohne Schlüssel) → Schätzung über Luftlinie. Ergebnisse werden
// im Browser zwischengespeichert, damit API-Limits nicht überschritten werden.
import type { LatLng, Ort } from './types';

export interface RouteErgebnis {
  km: number;
  min: number;
  geometrie: [number, number][]; // [lat, lng]
  legs: { km: number; min: number }[];
  geschaetzt?: boolean;
}

export interface Matrix {
  km: number[][];
  min: number[][];
  geschaetzt?: boolean;
}

export interface Routing {
  route(punkte: LatLng[]): Promise<RouteErgebnis>;
  matrix(punkte: LatLng[]): Promise<Matrix>;
  suche(text: string, nahe?: LatLng | null): Promise<Ort[]>;
}

// ---------- Cache ----------

const CACHE_KEY = 'mitfahr:routing:v1';
const MAX_EINTRAEGE = 400;
let speicher: Record<string, { t: number; v: unknown }> | null = null;
const laufend = new Map<string, Promise<unknown>>();

function cacheLaden() {
  if (speicher) return speicher;
  try {
    speicher = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}');
  } catch {
    speicher = {};
  }
  return speicher!;
}

function cacheSchreiben() {
  if (!speicher) return;
  const keys = Object.keys(speicher);
  if (keys.length > MAX_EINTRAEGE) {
    keys.sort((a, b) => speicher![a].t - speicher![b].t);
    for (const k of keys.slice(0, keys.length - MAX_EINTRAEGE)) delete speicher[k];
  }
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(speicher));
  } catch {
    /* Speicher voll – egal */
  }
}

const punktKey = (p: LatLng[]) => p.map((x) => `${x.lat.toFixed(5)},${x.lng.toFixed(5)}`).join(';');

async function gecacht<T>(key: string, laden: () => Promise<T & { geschaetzt?: boolean }>): Promise<T> {
  const c = typeof window !== 'undefined' ? cacheLaden() : {};
  if (c[key]) {
    c[key].t = Date.now();
    return c[key].v as T;
  }
  if (laufend.has(key)) return laufend.get(key) as Promise<T>;
  const p = laden().then((v) => {
    // Schätzungen nicht dauerhaft speichern – beim nächsten Mal echte Werte versuchen.
    if (typeof window !== 'undefined' && !v.geschaetzt) {
      c[key] = { t: Date.now(), v };
      cacheSchreiben();
    }
    laufend.delete(key);
    return v;
  }, (err) => {
    laufend.delete(key);
    throw err;
  });
  laufend.set(key, p);
  return p;
}

// ---------- Luftlinie (letzte Rückfallebene) ----------

export function luftlinieKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const UMWEGFAKTOR = 1.3; // Straße ist länger als Luftlinie
const KMH = 45;

const schaetzung: Routing = {
  async route(punkte) {
    const legs = punkte.slice(1).map((p, i) => {
      const k = luftlinieKm(punkte[i], p) * UMWEGFAKTOR;
      return { km: k, min: (k / KMH) * 60 };
    });
    return {
      km: legs.reduce((s, l) => s + l.km, 0),
      min: legs.reduce((s, l) => s + l.min, 0),
      geometrie: punkte.map((p) => [p.lat, p.lng] as [number, number]),
      legs,
      geschaetzt: true,
    };
  },
  async matrix(punkte) {
    const kmM = punkte.map((a) => punkte.map((b) => luftlinieKm(a, b) * UMWEGFAKTOR));
    return { km: kmM, min: kmM.map((r) => r.map((k) => (k / KMH) * 60)), geschaetzt: true };
  },
  async suche() {
    return [];
  },
};

// ---------- Öffentliche Dienste: OSRM + Photon ----------

const OSRM = 'https://router.project-osrm.org';

async function holeJson(url: string, ms = 8000): Promise<any> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

const lngLat = (p: LatLng[]) => p.map((x) => `${x.lng.toFixed(6)},${x.lat.toFixed(6)}`).join(';');

export const oeffentlich: Routing = {
  async route(punkte) {
    const j = await holeJson(`${OSRM}/route/v1/driving/${lngLat(punkte)}?overview=full&geometries=geojson&steps=false`);
    const r = j.routes?.[0];
    if (!r) throw new Error('Keine Route gefunden');
    return {
      km: r.distance / 1000,
      min: r.duration / 60,
      geometrie: r.geometry.coordinates.map((c: number[]) => [c[1], c[0]]),
      legs: r.legs.map((l: any) => ({ km: l.distance / 1000, min: l.duration / 60 })),
    };
  },
  async matrix(punkte) {
    const j = await holeJson(`${OSRM}/table/v1/driving/${lngLat(punkte)}?annotations=distance,duration`);
    if (!j.distances) throw new Error('Keine Matrix');
    return {
      km: j.distances.map((r: number[]) => r.map((m) => m / 1000)),
      min: j.durations.map((r: number[]) => r.map((s) => s / 60)),
    };
  },
  async suche(text, nahe) {
    const bias = nahe ? `&lat=${nahe.lat}&lon=${nahe.lng}` : '';
    const j = await holeJson(`https://photon.komoot.io/api/?q=${encodeURIComponent(text)}&lang=de&limit=8${bias}`, 6000);
    return (j.features ?? [])
      .filter((f: any) => ['AT', 'DE'].includes(f.properties?.countrycode))
      .slice(0, 6)
      .map((f: any) => {
        const p = f.properties;
        const strasse = p.street ? `${p.street}${p.housenumber ? ' ' + p.housenumber : ''}` : '';
        const teil1 = p.name && p.name !== p.street ? p.name : strasse;
        const teil2 = [p.name && p.name !== p.street ? strasse : '', [p.postcode, p.city ?? p.town ?? p.village].filter(Boolean).join(' ')]
          .filter(Boolean)
          .join(', ');
        return { label: [teil1, teil2].filter(Boolean).join(', '), lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0] };
      });
  },
};

// ---------- Kombination mit Cache und Rückfallebenen ----------

export function erstelleRouting(primaer: Routing | null): Routing {
  const kette = [primaer, oeffentlich].filter(Boolean) as Routing[];
  async function versuche<T>(f: (r: Routing) => Promise<T>, rueckfall: () => Promise<T>): Promise<T> {
    for (const r of kette) {
      try {
        return await f(r);
      } catch (e) {
        console.warn('Routing-Dienst nicht erreichbar, nächster Versuch …', e);
      }
    }
    return rueckfall();
  }
  return {
    route: (punkte) => gecacht(`r:${punktKey(punkte)}`, () => versuche((r) => r.route(punkte), () => schaetzung.route(punkte))),
    matrix: (punkte) => gecacht(`m:${punktKey(punkte)}`, () => versuche((r) => r.matrix(punkte), () => schaetzung.matrix(punkte))),
    suche: async (text, nahe) => {
      if (text.trim().length < 3) return [];
      for (const r of kette) {
        try {
          const e = await r.suche(text, nahe);
          if (e.length) return e;
        } catch (err) {
          console.warn('Adresssuche fehlgeschlagen', err);
        }
      }
      return [];
    },
  };
}

/** Routing über die Supabase Edge Function „routing“ (OpenRouteService). */
export function edgeRouting(aufruf: (body: object) => Promise<any>): Routing {
  return {
    route: (punkte) => aufruf({ aktion: 'route', punkte }),
    matrix: (punkte) => aufruf({ aktion: 'matrix', punkte }),
    suche: (text, nahe) => aufruf({ aktion: 'suche', text, nahe }),
  };
}
