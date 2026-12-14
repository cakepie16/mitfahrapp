// Routenplanung: optimierte Reihenfolge der Halte, Umwege und Kostenaufteilung.
import type { LatLng } from './types';
import type { Routing } from './routing';

export interface Halt {
  id: string;
  pos: LatLng;
}

export interface HaltErgebnis extends Halt {
  nr: number; // 1-basiert, in optimierter Reihenfolge
  ankunftMin: number; // Minuten nach Abfahrt
  streckeKm: number; // im Auto gefahrene Strecke bis zum Halt
  einzelUmwegKm: number; // Schule → Ziel → Zuhause minus Schule → Zuhause
  einzelUmwegMin: number;
  anteilKm: number; // Anteil am Gesamtumweg (proportional zum Einzelumweg)
  anteilMin: number;
}

export interface RoutenPlan {
  basis: { km: number; min: number };
  gesamt: { km: number; min: number };
  umwegKm: number;
  umwegMin: number;
  halte: HaltErgebnis[];
  weg: LatLng[]; // alle Punkte in Fahrreihenfolge (Schule, Wegpunkte, Halte, Zuhause)
  geschaetzt: boolean;
}

/** Zeit zum Aussteigen pro Halt – steigen mehrere an derselben Stelle aus, zählt sie nur einmal. */
export const HALTEZEIT_MIN = 1;
/** Ziele, die so nah beieinander liegen, sind derselbe Halt (z. B. alle zum Bahnhof). */
const GLEICHER_HALT_KM = 0.15;
/** Darunter gilt ein Ziel als „direkt auf der Strecke“. */
const NULL_SCHWELLE_KM = 0.2;

const nullen = (x: number) => (x < NULL_SCHWELLE_KM ? 0 : x);

function permutationen<T>(xs: T[]): T[][] {
  if (xs.length <= 1) return [xs];
  return xs.flatMap((x, i) => permutationen([...xs.slice(0, i), ...xs.slice(i + 1)]).map((r) => [x, ...r]));
}

/**
 * Plant die Route. `weg` ist die normale Strecke des Fahrers: [Schule, Wegpunkte …, Zuhause].
 * Wegpunkte werden immer in ihrer Reihenfolge angefahren; die Halte der Mitfahrer werden
 * an der günstigsten Stelle dazwischen eingefügt.
 */
export async function planeRoute(routing: Routing, weg: LatLng[], halte: Halt[]): Promise<RoutenPlan> {
  const k = weg.length - 2; // Anzahl Wegpunkte
  const punkte = [...weg.slice(0, -1), ...halte.map((h) => h.pos), weg[weg.length - 1]];
  const m = await routing.matrix(punkte);
  const E = punkte.length - 1;
  const via = Array.from({ length: k }, (_, i) => i + 1); // Indizes der Wegpunkte
  const stopp = halte.map((_, j) => k + 1 + j); // Indizes der Halte
  const summe = (folge: number[], mat: number[][]) => folge.slice(1).reduce((x, i, n) => x + mat[folge[n]][i], 0);
  const basisFolge = [0, ...via, E];
  const basis = { km: summe(basisFolge, m.km), min: summe(basisFolge, m.min) };
  if (!halte.length) {
    return { basis, gesamt: basis, umwegKm: 0, umwegMin: 0, halte: [], weg: [...weg], geschaetzt: !!m.geschaetzt };
  }

  // Beste Reihenfolge: alle Reihenfolgen ausprobieren, bei denen die Wegpunkte ihre Reihenfolge behalten
  let beste: number[] = [];
  let besteKm = Infinity;
  let besteMin = Infinity;
  for (const p of permutationen([...via, ...stopp])) {
    const vs = p.filter((i) => i <= k);
    if (vs.some((v, n) => v !== via[n])) continue;
    const folge = [0, ...p, E];
    const km = summe(folge, m.km);
    const min = summe(folge, m.min);
    if (km < besteKm - 0.01 || (Math.abs(km - besteKm) <= 0.01 && min < besteMin)) {
      beste = p;
      besteKm = km;
      besteMin = min;
    }
  }

  // Einzelumweg: günstigstes Einfügen nur dieses Ziels in die normale Strecke
  const einzel = stopp.map((i) => {
    let bestK = Infinity;
    let bestM = 0;
    for (let n = 0; n < basisFolge.length - 1; n++) {
      const a = basisFolge[n];
      const b = basisFolge[n + 1];
      const dk = m.km[a][i] + m.km[i][b] - m.km[a][b];
      if (dk < bestK) {
        bestK = dk;
        bestM = m.min[a][i] + m.min[i][b] - m.min[a][b];
      }
    }
    return { km: nullen(Math.max(0, bestK)), min: Math.max(0, bestM) };
  });
  // Wie oft wirklich angehalten wird: aufeinanderfolgende Ziele an derselben Stelle = ein Halt
  const halteFolge = beste.filter((i) => i > k);
  const neuerHalt = halteFolge.map((i, n) => n === 0 || m.km[halteFolge[n - 1]][i] >= GLEICHER_HALT_KM);
  const anzahlHalte = neuerHalt.filter(Boolean).length;

  const umwegKm = nullen(Math.max(0, besteKm - basis.km));
  const umwegMin = umwegKm === 0 ? 0 : Math.max(0, besteMin + HALTEZEIT_MIN * anzahlHalte - basis.min);
  const summeKm = einzel.reduce((x, e) => x + e.km, 0);
  const summeMin = einzel.reduce((x, e) => x + e.min, 0);

  let km = 0;
  let t = 0;
  let vorher = 0;
  let gehalten = 0;
  const ergebnis: HaltErgebnis[] = [];
  for (const i of beste) {
    km += m.km[vorher][i];
    t += m.min[vorher][i];
    vorher = i;
    if (i <= k) continue; // Wegpunkt
    if (gehalten > 0 && neuerHalt[gehalten]) t += HALTEZEIT_MIN;
    const j = i - k - 1;
    const e = einzel[j];
    ergebnis.push({
      ...halte[j],
      nr: ++gehalten,
      ankunftMin: t,
      streckeKm: km,
      einzelUmwegKm: e.km,
      einzelUmwegMin: e.min,
      anteilKm: summeKm > 0 ? (umwegKm * e.km) / summeKm : 0,
      anteilMin: summeMin > 0 ? (umwegMin * e.min) / summeMin : 0,
    });
  }

  return {
    basis,
    gesamt: { km: besteKm, min: besteMin + HALTEZEIT_MIN * anzahlHalte },
    umwegKm,
    umwegMin,
    halte: ergebnis,
    weg: [0, ...beste, E].map((i) => punkte[i]),
    geschaetzt: !!m.geschaetzt,
  };
}

/** Einzelumweg eines möglichen Ziels gegenüber der normalen Strecke `weg` (für die Buchungsprüfung). */
export async function einzelUmweg(routing: Routing, weg: LatLng[], ziel: LatLng) {
  const plan = await planeRoute(routing, weg, [{ id: 'ziel', pos: ziel }]);
  const h = plan.halte[0];
  return { km: h.einzelUmwegKm, min: h.einzelUmwegMin, geschaetzt: plan.geschaetzt };
}
