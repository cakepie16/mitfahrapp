// Reine Fachlogik ohne Seiteneffekte. Dieselben Regeln stehen serverseitig in
// supabase/migrations/0001_schema.sql (dort für Sicherheit, hier für die Anzeige).
// Nur Typ-Importe, damit `node --test` die Datei direkt ausführen kann.
import type { Buchung, BuchungStatus, Einstellungen, Fahrt, Sitz, StundenplanEintrag, StundenplanQuelle, StundenplanTag, PersonTyp } from './types';

// ---------- Zeit ----------

export const pad = (n: number) => String(n).padStart(2, '0');

/** Datum als YYYY-MM-DD in lokaler Zeit. */
export function isoDatum(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function hhmm(zeit: string | null | undefined): string {
  if (!zeit) return '';
  return zeit.slice(0, 5);
}

export function zeitZuMin(zeit: string): number {
  const [h, m] = zeit.split(':').map(Number);
  return h * 60 + m;
}

export function minZuZeit(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

export function datumZeit(datum: string, zeit: string): Date {
  return new Date(`${datum}T${hhmm(zeit)}:00`);
}

export function abfahrt(f: Pick<Fahrt, 'datum' | 'abfahrtszeit'>): Date {
  return datumZeit(f.datum, f.abfahrtszeit);
}

export function addMin(d: Date, min: number): Date {
  return new Date(d.getTime() + min * 60000);
}

export function minutenBis(ziel: Date, jetzt: Date): number {
  return (ziel.getTime() - jetzt.getTime()) / 60000;
}

/** Wochentag 1 = Montag … 7 = Sonntag */
export function wochentag(datum: string): number {
  const d = new Date(`${datum}T12:00:00`);
  return ((d.getDay() + 6) % 7) + 1;
}

export function tageAddieren(datum: string, tage: number): string {
  const d = new Date(`${datum}T12:00:00`);
  d.setDate(d.getDate() + tage);
  return isoDatum(d);
}

/** Buchungs- und Stornoschluss aus Abfahrt und Einstellungen. */
export function fristen(f: Pick<Fahrt, 'datum' | 'abfahrtszeit'>, e: Pick<Einstellungen, 'buchungsschluss_min' | 'stornoschluss_min'>) {
  const a = abfahrt(f);
  return {
    buchungsschluss: addMin(a, -e.buchungsschluss_min).toISOString(),
    stornoschluss: addMin(a, -e.stornoschluss_min).toISOString(),
  };
}

// ---------- Status ----------

export const AKTIV: BuchungStatus[] = ['warteliste', 'ausstehend', 'angenommen'];
export const ABSAGE: BuchungStatus[] = ['zurueckgezogen', 'kurzfristig_abgesagt'];

export function istAktiv(b: Pick<Buchung, 'status'>) {
  return AKTIV.includes(b.status);
}

/** Belegt einen Sitz: angenommen oder (nach der Fahrt) gefahren / nicht erschienen. */
export function belegtSitz(b: Pick<Buchung, 'status'>) {
  return b.status === 'angenommen' || b.status === 'gefahren' || b.status === 'nicht_erschienen';
}

export function plaetzeFuerMitfahrer(f: Pick<Fahrt, 'plaetze_gesamt' | 'bruder_faehrt_mit'>) {
  return f.plaetze_gesamt - (f.bruder_faehrt_mit ? 1 : 0);
}

/** Freie Plätze = Plätze für Mitfahrer − (1 falls Bruder) − angenommene Mitfahrer */
export function freiePlaetze(f: Pick<Fahrt, 'id' | 'plaetze_gesamt' | 'bruder_faehrt_mit'>, buchungen: Pick<Buchung, 'fahrt_id' | 'status'>[]) {
  const angenommen = buchungen.filter((b) => b.fahrt_id === f.id && belegtSitz(b)).length;
  return Math.max(0, plaetzeFuerMitfahrer(f) - angenommen);
}

// ---------- Sitzplan ----------

/** Alle möglichen Sitze (bis 7-Sitzer), in Anzeige-Reihenfolge */
export const ALLE_SITZE: Sitz[] = ['beifahrer', 'hinten_links', 'hinten_mitte', 'hinten_rechts', 'dritte_links', 'dritte_rechts'];
/** In dieser Reihenfolge werden Sitze bei Zusagen vergeben */
const VERGABE: Sitz[] = ['beifahrer', 'hinten_rechts', 'hinten_links', 'hinten_mitte', 'dritte_rechts', 'dritte_links'];

/** Sitze im Auto inklusive Fahrer */
export const SITZE_MIN = 2;
export const SITZE_MAX = 7;
export const SITZE_STANDARD = 5;

/** Welche Sitze hat ein Auto mit so vielen Plätzen für Mitfahrer (Sitze ohne Fahrer)? */
export function sitzeFuer(plaetze: number): Sitz[] {
  const p = Math.round(plaetze);
  if (p <= 1) return ['beifahrer'];
  if (p === 2) return ['beifahrer', 'hinten_mitte'];
  if (p === 3) return ['beifahrer', 'hinten_links', 'hinten_rechts'];
  if (p === 4) return ['beifahrer', 'hinten_links', 'hinten_mitte', 'hinten_rechts'];
  if (p === 5) return ['beifahrer', 'hinten_links', 'hinten_rechts', 'dritte_links', 'dritte_rechts'];
  return [...ALLE_SITZE];
}

/** Hat das Auto eine dritte Sitzreihe? */
export const dritteReihe = (plaetze: number) => sitzeFuer(plaetze).includes('dritte_links');

/** Sitze, auf die Mitfahrer verteilt werden (ohne Beifahrersitz, wenn der Bruder mitfährt) */
function vergabeReihe(f: Pick<Fahrt, 'bruder_faehrt_mit' | 'plaetze_gesamt'>): Sitz[] {
  const da = sitzeFuer(f.plaetze_gesamt);
  return VERGABE.filter((s) => da.includes(s) && !(s === 'beifahrer' && f.bruder_faehrt_mit));
}

export const SITZ_NAME: Record<Sitz, string> = {
  beifahrer: 'Beifahrersitz',
  hinten_links: 'hinten links',
  hinten_mitte: 'hinten Mitte',
  hinten_rechts: 'hinten rechts',
  dritte_links: 'dritte Reihe links',
  dritte_rechts: 'dritte Reihe rechts',
};

/**
 * Ordnet jedem Sitz die angenommene Buchung zu. Gespeicherte Sitzplätze haben Vorrang;
 * fehlende oder doppelte Plätze werden in Zusage-Reihenfolge aufgefüllt
 * (zuerst Beifahrer, falls der Bruder nicht mitfährt, dann die Rücksitze).
 */
export function sitzbelegung<B extends Pick<Buchung, 'id' | 'status' | 'sitzplatz' | 'erstellt_am'> & { entschieden_am?: string | null }>(
  f: Pick<Fahrt, 'bruder_faehrt_mit' | 'plaetze_gesamt'>,
  buchungen: B[],
): Record<Sitz, B | null> {
  const plan = Object.fromEntries(ALLE_SITZE.map((s) => [s, null])) as Record<Sitz, B | null>;
  const reihe = vergabeReihe(f);
  const reihenfolge = buchungen
    .filter(belegtSitz)
    .sort((a, b) => (a.entschieden_am ?? a.erstellt_am).localeCompare(b.entschieden_am ?? b.erstellt_am));
  const offen: B[] = [];
  for (const b of reihenfolge) {
    const s = b.sitzplatz;
    if (s && reihe.includes(s) && !plan[s]) plan[s] = b;
    else offen.push(b);
  }
  for (const b of offen) {
    const frei = reihe.find((s) => !plan[s]);
    if (frei) plan[frei] = b;
  }
  return plan;
}

/** Nächster freier Sitz für eine neue Zusage. */
export function naechsterSitz(f: Pick<Fahrt, 'bruder_faehrt_mit' | 'plaetze_gesamt'>, angenommene: Parameters<typeof sitzbelegung>[1]): Sitz | null {
  const plan = sitzbelegung(f, angenommene);
  return vergabeReihe(f).find((s) => !plan[s]) ?? null;
}

// ---------- Zuverlässigkeit und Rangliste ----------

/**
 * Zuverlässigkeit in % = gefahren ÷ (gefahren + kurzfristig abgesagt + nicht erschienen),
 * über die letzten 3 Monate. Ohne Daten: 100 %.
 */
export function zuverlaessigkeit(
  buchungenDerPerson: Pick<Buchung, 'status' | 'fahrt_id'>[],
  fahrtDatum: (fahrtId: string) => string | undefined,
  jetzt: Date,
): number {
  const grenze = new Date(jetzt);
  grenze.setMonth(grenze.getMonth() - 3);
  const ab = isoDatum(grenze);
  let gut = 0;
  let schlecht = 0;
  for (const b of buchungenDerPerson) {
    const d = fahrtDatum(b.fahrt_id);
    if (!d || d < ab) continue;
    if (b.status === 'gefahren') gut++;
    else if (b.status === 'kurzfristig_abgesagt' || b.status === 'nicht_erschienen') schlecht++;
  }
  if (gut + schlecht === 0) return 100;
  return Math.round((gut / (gut + schlecht)) * 100);
}

/** Noch nicht bewertete Mitfahrer zählen wie 3 Sterne. */
export const STANDARD_STERNE = 3;

/** Ranglisten-Punkte (0–100) = 70 % Zuverlässigkeit + 30 % Bewertung (Sterne ÷ 5 × 100). */
export function ranglistenPunkte(
  zuverl: number,
  sterne: number | null | undefined,
  e: Pick<Einstellungen, 'gewicht_zuverlaessigkeit' | 'gewicht_bewertung'>,
): number {
  const s = sterne ?? STANDARD_STERNE;
  const summe = e.gewicht_zuverlaessigkeit + e.gewicht_bewertung || 1;
  return Math.round((e.gewicht_zuverlaessigkeit * zuverl + e.gewicht_bewertung * (s / 5) * 100) / summe);
}

/** Warteliste: nach Punkten absteigend, bei Gleichstand nach Zeitpunkt der Anmeldung. */
export function wartelisteSortieren<B extends Pick<Buchung, 'erstellt_am'>>(liste: B[], punkte: (b: B) => number): B[] {
  return [...liste].sort((a, b) => punkte(b) - punkte(a) || a.erstellt_am.localeCompare(b.erstellt_am));
}

// ---------- Fristen ----------

export function buchbar(f: Pick<Fahrt, 'status' | 'buchungsschluss' | 'datum' | 'abfahrtszeit'>, jetzt: Date) {
  if (f.status !== 'geplant') return false;
  const schluss = f.buchungsschluss ? new Date(f.buchungsschluss) : abfahrt(f);
  return jetzt < schluss;
}

export function zurueckziehbar(f: Pick<Fahrt, 'status' | 'stornoschluss' | 'datum' | 'abfahrtszeit'>, jetzt: Date) {
  if (f.status !== 'geplant') return false;
  const schluss = f.stornoschluss ? new Date(f.stornoschluss) : abfahrt(f);
  return jetzt < schluss;
}

/** Ergebnis beim Zurückziehen: kurzfristig, wenn eine Zusage/Anfrage weniger als 30 Min. vorher zurückgezogen wird. */
export function stornoErgebnis(
  b: Pick<Buchung, 'status'>,
  f: Pick<Fahrt, 'datum' | 'abfahrtszeit'>,
  e: Pick<Einstellungen, 'kurzfristig_grenze_min'>,
  jetzt: Date,
): { status: BuchungStatus; minutenVorher: number } {
  const minutenVorher = Math.floor(minutenBis(abfahrt(f), jetzt));
  const zaehlt = b.status === 'angenommen' || b.status === 'ausstehend';
  const kurz = zaehlt && minutenVorher < e.kurzfristig_grenze_min;
  return { status: kurz ? 'kurzfristig_abgesagt' : 'zurueckgezogen', minutenVorher };
}

/** „Bin beim Auto“ ab 15 Minuten vor Abfahrt bis 30 Minuten danach. */
export function binBeimAutoMoeglich(f: Pick<Fahrt, 'datum' | 'abfahrtszeit' | 'status'>, jetzt: Date) {
  const m = minutenBis(abfahrt(f), jetzt);
  return f.status === 'geplant' && m <= 15 && m >= -30;
}

// ---------- Stundenplan und Bruder-Regel ----------

/**
 * Unterrichtsende einer Person an einem Tag. Liegt für den Tag ein iCal-Import vor,
 * zählt nur dieser (kein Eintrag = kein Unterricht, z. B. Ferien oder Entfall).
 * Sonst gilt der Wochenplan.
 */
export function unterrichtsende(
  person: PersonTyp,
  datum: string,
  plan: StundenplanEintrag[],
  tage: StundenplanTag[],
  quellen: StundenplanQuelle[],
): string | null {
  const q = quellen.find((x) => x.person === person);
  if (q?.import_von && q.import_bis && datum >= q.import_von && datum <= q.import_bis) {
    return tage.find((t) => t.person === person && t.datum === datum)?.unterrichtsende ?? null;
  }
  const wt = wochentag(datum);
  const e = plan.find(
    (p) =>
      p.person === person &&
      p.wochentag === wt &&
      (!p.gueltig_ab || p.gueltig_ab <= datum) &&
      (!p.gueltig_bis || p.gueltig_bis >= datum),
  );
  return e ? hhmm(e.unterrichtsende) : null;
}

/** Endet der Unterricht des Bruders im Zeitfenster um die Abfahrt (Standard ±15 Min.)? */
export function bruderImFenster(abfahrtszeit: string, bruderEnde: string | null, fensterMin: number): boolean {
  if (!bruderEnde) return false;
  return Math.abs(zeitZuMin(bruderEnde) - zeitZuMin(abfahrtszeit)) <= fensterMin;
}

// ---------- Kosten ----------

export interface KostenParameter {
  verbrauch: number; // l/100 km
  spritpreis: number; // €/l
  verschleiss: number; // €/km (0 = aus)
}

export function kostenParameter(f: Pick<Fahrt, 'verbrauch_l_100km' | 'spritpreis_eur' | 'verschleiss_eur_km' | 'status'> | null, e: Einstellungen): KostenParameter {
  // Abgeschlossene Fahrten behalten die Werte, die zum Zeitpunkt der Fahrt galten.
  if (f && f.status === 'abgeschlossen' && f.verbrauch_l_100km != null && f.spritpreis_eur != null) {
    return { verbrauch: f.verbrauch_l_100km, spritpreis: f.spritpreis_eur, verschleiss: f.verschleiss_eur_km ?? 0 };
  }
  return {
    verbrauch: e.standard_verbrauch,
    spritpreis: e.standard_spritpreis,
    verschleiss: e.verschleiss_aktiv ? e.verschleiss_eur_km : 0,
  };
}

/** Extrakosten = Umweg (km) × Verbrauch/100 × Spritpreis (+ optional Verschleiß pro km) */
export function extrakosten(umwegKm: number, p: KostenParameter): number {
  const km = Math.max(0, umwegKm);
  return Math.round((km * (p.verbrauch / 100) * p.spritpreis + km * p.verschleiss) * 100) / 100;
}

export function rundeAufHalbe(x: number): number {
  return Math.round(x * 2) / 2;
}

/** Dosen inkl. Pfand, auf halbe Dosen gerundet (angefangene Dose = halb volle Dose). */
export function dosen(eur: number, preisOhnePfand: number, pfand: number): number {
  const preis = preisOhnePfand + pfand;
  if (preis <= 0) return 0;
  return rundeAufHalbe(eur / preis);
}

// ---------- Format ----------

export function euro(x: number, ca = false): string {
  return (ca ? 'ca. ' : '') + x.toLocaleString('de-AT', { style: 'currency', currency: 'EUR' });
}

export function km(x: number, nachkomma = 1): string {
  return `${x.toLocaleString('de-AT', { minimumFractionDigits: nachkomma, maximumFractionDigits: nachkomma })} km`;
}

export function vorname(name: string | null | undefined): string {
  return (name ?? '').trim().split(/\s+/)[0] || '?';
}

export function initialen(name: string | null | undefined): string {
  const teile = (name ?? '').replace(/[^\p{L}\s]/gu, '').trim().split(/\s+/).filter(Boolean);
  return ((teile[0]?.[0] ?? '?') + (teile[1]?.[0] ?? '')).toUpperCase();
}

export function dauerText(min: number): string {
  const m = Math.round(min);
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r} Minuten`;
  return `${h} ${h === 1 ? 'Stunde' : 'Stunden'}${r ? ` ${r} Minuten` : ''}`;
}

const WOCHENTAGE = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const WOCHENTAGE_LANG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];

export function datumText(datum: string, heute = isoDatum(new Date()), lang = false): string {
  const d = new Date(`${datum}T12:00:00`);
  const morgen = tageAddieren(heute, 1);
  const tag = `${d.getDate()}.${d.getMonth() + 1}.`;
  if (datum === heute) return `Heute, ${tag}`;
  if (datum === morgen) return `Morgen, ${tag}`;
  return `${(lang ? WOCHENTAGE_LANG : WOCHENTAGE)[d.getDay()]}, ${tag}`;
}

export function wochentagName(wt: number): string {
  return WOCHENTAGE_LANG[wt % 7];
}
