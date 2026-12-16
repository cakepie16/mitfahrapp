// Autos des Fahrers: mehrere Autos, eines davon ist das Standardauto; jede Fahrt kann ein eigenes haben.
import type { Auto, Einstellungen, Fahrt } from './types';

/** Alle Autos. Ohne gespeicherte Liste gibt es ein Auto aus den bisherigen Einzel-Einstellungen. */
export function autoListe(e: Einstellungen | null | undefined): Auto[] {
  if (!e) return [{ id: 'standard', name: 'Mein Auto', farbe: null, plaetze: 4 }];
  if (Array.isArray(e.autos) && e.autos.length) return e.autos;
  return [{ id: 'standard', name: e.auto_modell?.trim() || 'Mein Auto', farbe: e.auto_farbe ?? null, plaetze: e.plaetze_gesamt }];
}

export function standardAuto(e: Einstellungen | null | undefined): Auto {
  const liste = autoListe(e);
  return liste.find((a) => a.id === e?.standard_auto_id) ?? liste[0];
}

/** Mit welchem Auto fährt diese Fahrt? (unbekannt/leer = Standardauto) */
export function autoVon(e: Einstellungen | null | undefined, f: Pick<Fahrt, 'auto_id'>): Auto {
  return autoListe(e).find((a) => a.id === f.auto_id) ?? standardAuto(e);
}

/** Wird ein Auto-Name angezeigt? Nur wenn es mehrere Autos gibt oder ein Modell eingetragen ist. */
export function autoNameZeigen(e: Einstellungen | null | undefined, a: Auto): boolean {
  return autoListe(e).length > 1 || a.name !== 'Mein Auto';
}

export const neueAutoId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `auto-${Date.now()}-${Math.random().toString(36).slice(2)}`;
