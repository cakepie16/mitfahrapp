// Zeitraum-Auswahl für alle Statistiken
import { isoDatum, tageAddieren } from './logic';

export type ZeitraumArt =
  | 'woche'
  | 'monat'
  | 'letzter_monat'
  | 'schuljahr'
  | 'letztes_schuljahr'
  | 'vor_einem_jahr'
  | 'gesamt'
  | 'eigener';

export interface Zeitraum {
  art: ZeitraumArt;
  von?: string; // nur bei „eigener“
  bis?: string;
}

export const ZEITRAUM_NAMEN: Record<ZeitraumArt, string> = {
  woche: 'Diese Woche',
  monat: 'Dieser Monat',
  letzter_monat: 'Letzter Monat',
  schuljahr: 'Dieses Schuljahr',
  letztes_schuljahr: 'Letztes Schuljahr',
  vor_einem_jahr: 'Vor einem Jahr (gleicher Monat)',
  gesamt: 'Gesamt',
  eigener: 'Eigener Zeitraum',
};

const MONATE = ['Jänner', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

export function monatName(m: number) {
  return MONATE[m];
}

/** Schuljahr in Österreich: 1. September bis 31. August */
function schuljahrStart(d: Date): number {
  return d.getMonth() >= 8 ? d.getFullYear() : d.getFullYear() - 1;
}

/** Liefert [von, bis] als YYYY-MM-DD (beide inklusive). */
export function zeitraumGrenzen(z: Zeitraum, heute = new Date(), fruehestes = '2020-01-01'): { von: string; bis: string; text: string } {
  const j = heute.getFullYear();
  const m = heute.getMonth();
  const monat = (jahr: number, mon: number) => {
    const von = new Date(jahr, mon, 1);
    const bis = new Date(jahr, mon + 1, 0);
    return { von: isoDatum(von), bis: isoDatum(bis), text: `${MONATE[von.getMonth()]} ${von.getFullYear()}` };
  };
  switch (z.art) {
    case 'woche': {
      const wt = (heute.getDay() + 6) % 7;
      const von = tageAddieren(isoDatum(heute), -wt);
      return { von, bis: tageAddieren(von, 6), text: 'diese Woche' };
    }
    case 'monat':
      return { ...monat(j, m), text: `im ${MONATE[m]}` };
    case 'letzter_monat': {
      const r = monat(j, m - 1);
      return { ...r, text: `im ${r.text.split(' ')[0]}` };
    }
    case 'schuljahr': {
      const s = schuljahrStart(heute);
      return { von: `${s}-09-01`, bis: `${s + 1}-08-31`, text: `im Schuljahr ${s}/${String(s + 1).slice(2)}` };
    }
    case 'letztes_schuljahr': {
      const s = schuljahrStart(heute) - 1;
      return { von: `${s}-09-01`, bis: `${s + 1}-08-31`, text: `im Schuljahr ${s}/${String(s + 1).slice(2)}` };
    }
    case 'vor_einem_jahr': {
      const r = monat(j - 1, m);
      return { ...r, text: `im ${r.text}` };
    }
    case 'gesamt':
      return { von: fruehestes, bis: isoDatum(heute), text: 'insgesamt' };
    case 'eigener': {
      const von = z.von || isoDatum(new Date(j, m, 1));
      const bis = z.bis || isoDatum(heute);
      const f = (s: string) => s.split('-').reverse().join('.');
      return { von, bis, text: `von ${f(von)} bis ${f(bis)}` };
    }
  }
}

export type Raster = 'tag' | 'woche' | 'monat';

/** Die x-Achse passt sich dem Zeitraum an: Tage, Wochen oder Monate. */
export function raster(von: string, bis: string): Raster {
  const tage = (new Date(bis).getTime() - new Date(von).getTime()) / 86400000;
  if (tage <= 31) return 'tag';
  if (tage <= 190) return 'woche';
  return 'monat';
}

/** Schlüssel des Rasterfelds für ein Datum */
export function rasterKey(datum: string, r: Raster): string {
  if (r === 'tag') return datum;
  if (r === 'monat') return datum.slice(0, 7);
  const d = new Date(`${datum}T12:00:00`);
  const wt = (d.getDay() + 6) % 7;
  return tageAddieren(datum, -wt);
}

export function rasterFelder(von: string, bis: string, r: Raster): string[] {
  const felder: string[] = [];
  let d = rasterKey(von, r);
  const ende = rasterKey(bis, r);
  let sicherung = 0;
  while (d <= ende && sicherung++ < 1000) {
    felder.push(d);
    if (r === 'tag') d = tageAddieren(d, 1);
    else if (r === 'woche') d = tageAddieren(d, 7);
    else {
      const [y, mo] = d.split('-').map(Number);
      d = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`;
    }
  }
  return felder;
}

export function rasterLabel(key: string, r: Raster): string {
  if (r === 'monat') {
    const [y, mo] = key.split('-').map(Number);
    return `${MONATE[mo - 1].slice(0, 3)} ${String(y).slice(2)}`;
  }
  const [, mo, d] = key.split('-').map(Number);
  return `${d}.${mo}.`;
}

const SPEICHER = 'mitfahr:zeitraum';

export function zeitraumLaden(): Zeitraum {
  try {
    const z = JSON.parse(localStorage.getItem(SPEICHER) || 'null');
    if (z && z.art in ZEITRAUM_NAMEN) return z;
  } catch {
    /* */
  }
  return { art: 'monat' };
}

export function zeitraumSpeichern(z: Zeitraum) {
  try {
    localStorage.setItem(SPEICHER, JSON.stringify(z));
  } catch {
    /* */
  }
}
