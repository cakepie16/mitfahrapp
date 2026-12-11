// Statistiken – werden aus den Buchungen berechnet, es gibt keine eigene Statistik-Tabelle.
import type { Buchung, Fahrt, Profil, Sitz } from './types';
import { ABSAGE, SITZ_NAME, isoDatum, rundeAufHalbe, zuverlaessigkeit } from './logic';
import { rasterFelder, rasterKey, type Raster } from './zeitraum';

export interface StatBasis {
  fahrten: Fahrt[];
  buchungen: Buchung[];
  von: string;
  bis: string;
}

const imZeitraum = (f: Fahrt | undefined, von: string, bis: string) => !!f && f.datum >= von && f.datum <= bis;

export function fahrtIndex(fahrten: Fahrt[]) {
  return new Map(fahrten.map((f) => [f.id, f]));
}

export function gespartMin(b: Buchung, heimweg: number | null | undefined): number {
  if (b.status !== 'gefahren' || !heimweg) return 0;
  return Math.max(0, heimweg - (b.fahrzeit_min ?? 0));
}

export interface MitfahrerZeile {
  id: string;
  name: string;
  sterne: number | null;
  zuverlaessigkeit: number;
  punkte: number;
  mitfahrten: number;
  nichtErschienen: number;
  kurzfristig: number;
  absagen: number;
  absageMinutenSchnitt: number | null;
  umwegKm: number;
  kosten: number;
  umwegSchnitt: number;
  letzteFahrt: string | null;
  gespartMin: number;
}

export function mitfahrerZeilen(
  basis: StatBasis,
  profile: Profil[],
  sterne: (id: string) => number | null,
  punkte: (zuverl: number, sterne: number | null) => number,
  jetzt = new Date(),
): MitfahrerZeile[] {
  const fIdx = fahrtIndex(basis.fahrten);
  const datum = (id: string) => fIdx.get(id)?.datum;
  return profile
    .filter((p) => p.rolle === 'mitfahrer' && p.status !== 'wartend' && p.status !== 'abgelehnt')
    .map((p) => {
      const alle = basis.buchungen.filter((b) => b.user_id === p.id);
      const imZ = alle.filter((b) => imZeitraum(fIdx.get(b.fahrt_id), basis.von, basis.bis));
      const gefahren = imZ.filter((b) => b.status === 'gefahren');
      const absagen = imZ.filter((b) => ABSAGE.includes(b.status));
      const mitMin = absagen.filter((b) => b.storno_minuten_vor_abfahrt != null);
      const umweg = gefahren.reduce((s, b) => s + (b.umweg_km ?? 0), 0);
      const zuv = zuverlaessigkeit(alle, datum, jetzt);
      const st = sterne(p.id);
      const letzte = gefahren.map((b) => datum(b.fahrt_id)!).sort().pop() ?? null;
      return {
        id: p.id,
        name: p.name ?? p.email,
        sterne: st,
        zuverlaessigkeit: zuv,
        punkte: punkte(zuv, st),
        mitfahrten: gefahren.length,
        nichtErschienen: imZ.filter((b) => b.status === 'nicht_erschienen').length,
        kurzfristig: imZ.filter((b) => b.status === 'kurzfristig_abgesagt').length,
        absagen: absagen.length,
        absageMinutenSchnitt: mitMin.length ? mitMin.reduce((s, b) => s + (b.storno_minuten_vor_abfahrt ?? 0), 0) / mitMin.length : null,
        umwegKm: umweg,
        kosten: gefahren.reduce((s, b) => s + (b.extrakosten_eur ?? 0), 0),
        umwegSchnitt: gefahren.length ? umweg / gefahren.length : 0,
        letzteFahrt: letzte,
        gespartMin: gefahren.reduce((s, b) => s + gespartMin(b, p.heimweg_min_ohne_auto), 0),
      };
    });
}

export interface Gesamt {
  fahrten: number;
  mitfahrten: number;
  fahrtenMitBruder: number;
  umwegKm: number;
  kosten: number;
  auslastung: number;
  gespartMin: number;
}

export function gesamtUebersicht(basis: StatBasis, heimweg: (userId: string | null) => number | null): Gesamt {
  const fahrten = basis.fahrten.filter((f) => f.status === 'abgeschlossen' && imZeitraum(f, basis.von, basis.bis));
  const ids = new Set(fahrten.map((f) => f.id));
  const gefahren = basis.buchungen.filter((b) => b.status === 'gefahren' && ids.has(b.fahrt_id));
  const bruder = fahrten.filter((f) => f.bruder_faehrt_mit).length;
  return {
    fahrten: fahrten.length,
    mitfahrten: gefahren.length,
    fahrtenMitBruder: bruder,
    umwegKm: gefahren.reduce((s, b) => s + (b.umweg_km ?? 0), 0),
    kosten: gefahren.reduce((s, b) => s + (b.extrakosten_eur ?? 0), 0),
    auslastung: fahrten.length ? (gefahren.length + bruder) / fahrten.length : 0,
    gespartMin: gefahren.reduce((s, b) => s + gespartMin(b, heimweg(b.user_id)), 0),
  };
}

/** „Mitfahrer des Monats“: meiste Fahrten im aktuellen Monat bei 100 % Zuverlässigkeit. */
export function mitfahrerDesMonats(fahrten: Fahrt[], buchungen: Buchung[], profile: Profil[], jetzt = new Date()): { id: string; name: string; fahrten: number } | null {
  const monat = isoDatum(jetzt).slice(0, 7);
  const fIdx = fahrtIndex(fahrten);
  let best: { id: string; name: string; fahrten: number } | null = null;
  for (const p of profile.filter((x) => x.rolle === 'mitfahrer')) {
    const eigene = buchungen.filter((b) => b.user_id === p.id);
    const imMonat = eigene.filter((b) => fIdx.get(b.fahrt_id)?.datum.startsWith(monat));
    if (imMonat.some((b) => b.status === 'kurzfristig_abgesagt' || b.status === 'nicht_erschienen')) continue;
    const n = imMonat.filter((b) => b.status === 'gefahren').length;
    if (n > 0 && (!best || n > best.fahrten)) best = { id: p.id, name: p.name ?? '', fahrten: n };
  }
  return best;
}

export type Kennzahl = 'mitfahrten' | 'umweg' | 'kosten' | 'gespart';

export const KENNZAHL_NAMEN: Record<Kennzahl, string> = {
  mitfahrten: 'Mitfahrten',
  umweg: 'Umweg in km',
  kosten: 'Extrakosten in €',
  gespart: 'Gesparte Zeit in Min.',
};

export function diagrammReihen(
  basis: StatBasis,
  personen: { id: string; name: string; heimweg: number | null }[],
  kennzahl: Kennzahl,
  r: Raster,
): { felder: string[]; reihen: { id: string; name: string; werte: number[] }[] } {
  const felder = rasterFelder(basis.von, basis.bis, r);
  const pos = new Map(felder.map((f, i) => [f, i]));
  const fIdx = fahrtIndex(basis.fahrten);
  const reihen = personen.map((p) => {
    const werte = felder.map(() => 0);
    for (const b of basis.buchungen) {
      if (b.user_id !== p.id || b.status !== 'gefahren') continue;
      const f = fIdx.get(b.fahrt_id);
      if (!imZeitraum(f, basis.von, basis.bis)) continue;
      const i = pos.get(rasterKey(f!.datum, r));
      if (i == null) continue;
      werte[i] +=
        kennzahl === 'mitfahrten' ? 1 : kennzahl === 'umweg' ? b.umweg_km ?? 0 : kennzahl === 'kosten' ? b.extrakosten_eur ?? 0 : gespartMin(b, p.heimweg);
    }
    return { id: p.id, name: p.name, werte };
  });
  return { felder, reihen };
}

// ---------- Eigene Statistik ----------

export interface EigeneStatistik {
  mitfahrten: number;
  umwegKm: number;
  kostenGerundet: number;
  liste: { datum: string; kosten: number; fahrtId: string }[];
  gespartMin: number;
  gemeinsamKm: number;
  lieblingsSitz: string | null;
  laengsteSerie: number;
}

export function eigeneStatistik(basis: StatBasis, ich: Profil): EigeneStatistik {
  const fIdx = fahrtIndex(basis.fahrten);
  const eigene = basis.buchungen.filter((b) => b.user_id === ich.id);
  const gefahren = eigene
    .filter((b) => b.status === 'gefahren' && imZeitraum(fIdx.get(b.fahrt_id), basis.von, basis.bis))
    .sort((a, b) => fIdx.get(b.fahrt_id)!.datum.localeCompare(fIdx.get(a.fahrt_id)!.datum));
  const sitze = new Map<Sitz, number>();
  for (const b of gefahren) if (b.sitzplatz) sitze.set(b.sitzplatz, (sitze.get(b.sitzplatz) ?? 0) + 1);
  const lieblings = [...sitze.entries()].sort((a, b) => b[1] - a[1])[0];

  // Längste Serie: aufeinanderfolgende stattgefundene Fahrten, bei denen ich dabei war
  const dabei = new Set(eigene.filter((b) => b.status === 'gefahren').map((b) => b.fahrt_id));
  const abgeschlossen = basis.fahrten
    .filter((f) => f.status === 'abgeschlossen' && imZeitraum(f, basis.von, basis.bis))
    .sort((a, b) => (a.datum + a.abfahrtszeit).localeCompare(b.datum + b.abfahrtszeit));
  let serie = 0;
  let laengste = 0;
  for (const f of abgeschlossen) {
    serie = dabei.has(f.id) ? serie + 1 : 0;
    laengste = Math.max(laengste, serie);
  }

  const kosten = gefahren.reduce((s, b) => s + (b.extrakosten_eur ?? 0), 0);
  return {
    mitfahrten: gefahren.length,
    umwegKm: gefahren.reduce((s, b) => s + (b.umweg_km ?? 0), 0),
    kostenGerundet: rundeAufHalbe(kosten),
    liste: gefahren.map((b) => ({ datum: fIdx.get(b.fahrt_id)!.datum, kosten: b.extrakosten_eur ?? 0, fahrtId: b.fahrt_id })),
    gespartMin: gefahren.reduce((s, b) => s + gespartMin(b, ich.heimweg_min_ohne_auto), 0),
    gemeinsamKm: gefahren.reduce((s, b) => s + (b.strecke_km ?? 0), 0),
    lieblingsSitz: lieblings ? SITZ_NAME[lieblings[0]] : null,
    laengsteSerie: laengste,
  };
}

const VERGLEICHE: [number, string][] = [
  [20, 'einmal bis Linz'],
  [110, 'einmal bis Salzburg'],
  [190, 'einmal bis Wien'],
  [250, 'einmal bis München'],
  [480, 'einmal bis Venedig'],
  [620, 'einmal bis Berlin'],
  [1000, 'einmal bis Paris'],
  [2000, 'einmal bis Lissabon'],
  [3500, 'einmal bis zum Nordkap'],
];

export function kmVergleich(kmWert: number): string | null {
  let text: string | null = null;
  for (const [k, t] of VERGLEICHE) if (kmWert >= k) text = t;
  return text;
}

// ---------- CSV ----------

export function csv(zeilen: (string | number | null)[][]): string {
  const zelle = (x: string | number | null) => {
    if (x == null) return '';
    const s = typeof x === 'number' ? x.toLocaleString('de-AT', { maximumFractionDigits: 2, useGrouping: false }) : x;
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  // BOM, damit Excel Umlaute richtig liest; Semikolon wie in Excel (de-AT) üblich
  return '﻿' + zeilen.map((z) => z.map(zelle).join(';')).join('\r\n');
}
