// Mehrere Fahrer: Der Admin fährt mit den allgemeinen Einstellungen, weitere Fahrer mit ihren eigenen.
import { FAHRER_FELDER, type Einstellungen, type Fahrt, type FahrerDaten, type Snapshot } from './types';

/** Die eigene Fahrer-Zeile (auch wenn noch beantragt oder gesperrt) */
export function meinFahrer(snap: Snapshot): FahrerDaten | null {
  return snap.fahrer.find((f) => f.user_id === snap.ich.id) ?? null;
}

/** Ist der angemeldete Nutzer ein freigeschalteter (Nicht-Admin-)Fahrer? */
export function binFahrer(snap: Snapshot): boolean {
  return snap.ich.rolle !== 'admin' && snap.ich.status === 'freigeschaltet' && meinFahrer(snap)?.status === 'aktiv';
}

/** Darf der angemeldete Nutzer diese Fahrt verwalten (annehmen, ablehnen, …)? */
export function darfVerwalten(snap: Snapshot, f: Pick<Fahrt, 'fahrer_id'>): boolean {
  if (snap.ich.rolle === 'admin') return true;
  return !!f.fahrer_id && f.fahrer_id === snap.ich.id && binFahrer(snap);
}

/** Gehört die Fahrt dem Admin? */
export const istAdminFahrt = (f: Pick<Fahrt, 'fahrer_id'>) => !f.fahrer_id;

/** Einstellungen eines Fahrers: allgemeine Einstellungen, überschrieben mit seinen eigenen. */
export function einstellungenFuer(snap: Pick<Snapshot, 'einstellungen' | 'fahrer'>, fahrerId: string | null | undefined): Einstellungen | null {
  const e = snap.einstellungen;
  if (!e || !fahrerId) return e;
  const fa = snap.fahrer.find((x) => x.user_id === fahrerId);
  if (!fa) return e;
  return mitFahrerWerten(e, fa);
}

/** Allgemeine Einstellungen mit den Werten eines Fahrers überschreiben */
export function mitFahrerWerten(e: Einstellungen, fa: Partial<FahrerDaten>): Einstellungen {
  const x: Einstellungen = { ...e, pause_von: null, pause_bis: null };
  for (const k of FAHRER_FELDER) if (fa[k] !== undefined) (x as unknown as Record<string, unknown>)[k] = fa[k];
  return x;
}

/** Einstellungen, die für diese Fahrt gelten (Route, Umweg, Kosten, Fristen, Auto) */
export function fahrtEinstellungen(snap: Pick<Snapshot, 'einstellungen' | 'fahrer'>, f: Pick<Fahrt, 'fahrer_id'>): Einstellungen | null {
  return einstellungenFuer(snap, f.fahrer_id);
}

/** Nur die Fahrer-Felder aus Einstellungen (zum Speichern in der Tabelle „fahrer“) */
export function fahrerFelder(e: Einstellungen): Partial<FahrerDaten> {
  const r: Record<string, unknown> = {};
  for (const k of FAHRER_FELDER) r[k] = e[k] ?? null;
  return r as Partial<FahrerDaten>;
}

/** Name des Fahrers einer Fahrt */
export function fahrerName(snap: Snapshot, f: Pick<Fahrt, 'fahrer_id'>): string {
  const id = f.fahrer_id ?? snap.fahrerId;
  if (id && id === snap.ich.id) return snap.ich.name ?? 'Ich';
  return (id && snap.personen[id]?.name) || 'Fahrer';
}
