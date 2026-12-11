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
  geschaetzt: boolean;
}

/** Zeit zum Aussteigen pro Halt */
export const HALTEZEIT_MIN = 1;
/** Darunter gilt ein Ziel als „direkt auf der Strecke“. */
const NULL_SCHWELLE_KM = 0.2;

const nullen = (x: number) => (x < NULL_SCHWELLE_KM ? 0 : x);

function permutationen<T>(xs: T[]): T[][] {
  if (xs.length <= 1) return [xs];
  return xs.flatMap((x, i) => permutationen([...xs.slice(0, i), ...xs.slice(i + 1)]).map((r) => [x, ...r]));
}

export async function planeRoute(routing: Routing, start: LatLng, ende: LatLng, halte: Halt[]): Promise<RoutenPlan> {
  const punkte = [start, ...halte.map((h) => h.pos), ende];
  const m = await routing.matrix(punkte);
  const E = punkte.length - 1;
  const basis = { km: m.km[0][E], min: m.min[0][E] };
  if (!halte.length) {
    return { basis, gesamt: basis, umwegKm: 0, umwegMin: 0, halte: [], geschaetzt: !!m.geschaetzt };
  }

  // Beste Reihenfolge (bei max. 4 Halten reicht Ausprobieren aller Reihenfolgen)
  let beste: number[] = [];
  let besteKm = Infinity;
  let besteMin = Infinity;
  for (const p of permutationen(halte.map((_, i) => i + 1))) {
    let k = 0;
    let t = 0;
    let vorher = 0;
    for (const i of [...p, E]) {
      k += m.km[vorher][i];
      t += m.min[vorher][i];
      vorher = i;
    }
    if (k < besteKm - 0.01 || (Math.abs(k - besteKm) <= 0.01 && t < besteMin)) {
      beste = p;
      besteKm = k;
      besteMin = t;
    }
  }

  const einzel = halte.map((_, j) => {
    const i = j + 1;
    return {
      km: nullen(Math.max(0, m.km[0][i] + m.km[i][E] - basis.km)),
      min: Math.max(0, m.min[0][i] + m.min[i][E] - basis.min),
    };
  });
  const umwegKm = nullen(Math.max(0, besteKm - basis.km));
  const umwegMin = umwegKm === 0 ? 0 : Math.max(0, besteMin + HALTEZEIT_MIN * halte.length - basis.min);
  const summeKm = einzel.reduce((s, e) => s + e.km, 0);
  const summeMin = einzel.reduce((s, e) => s + e.min, 0);

  let k = 0;
  let t = 0;
  let vorher = 0;
  const ergebnis: HaltErgebnis[] = beste.map((i, n) => {
    k += m.km[vorher][i];
    t += m.min[vorher][i] + (n > 0 ? HALTEZEIT_MIN : 0);
    vorher = i;
    const e = einzel[i - 1];
    return {
      ...halte[i - 1],
      nr: n + 1,
      ankunftMin: t,
      streckeKm: k,
      einzelUmwegKm: e.km,
      einzelUmwegMin: e.min,
      anteilKm: summeKm > 0 ? (umwegKm * e.km) / summeKm : 0,
      anteilMin: summeMin > 0 ? (umwegMin * e.min) / summeMin : 0,
    };
  });

  return {
    basis,
    gesamt: { km: besteKm, min: besteMin + HALTEZEIT_MIN * halte.length },
    umwegKm,
    umwegMin,
    halte: ergebnis,
    geschaetzt: !!m.geschaetzt,
  };
}

/** Einzelumweg eines möglichen Ziels gegenüber der normalen Route (für die Buchungsprüfung). */
export async function einzelUmweg(routing: Routing, start: LatLng, ende: LatLng, ziel: LatLng) {
  const m = await routing.matrix([start, ziel, ende]);
  return {
    km: nullen(Math.max(0, m.km[0][1] + m.km[1][2] - m.km[0][2])),
    min: Math.max(0, m.min[0][1] + m.min[1][2] - m.min[0][2]),
    geschaetzt: !!m.geschaetzt,
  };
}
