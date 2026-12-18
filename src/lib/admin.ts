// Aktionen des Fahrers (Admin). Die Datenbank erlaubt diese Zugriffe nur dem Admin (Row Level Security).
import type { Backend } from './backend/types';
import type { Auto, Buchung, Einstellungen, Fahrt, Ort, Sitz, Snapshot, StundenplanTag } from './types';
import { autoListe, autoVon, standardAuto } from './auto';
import { binFahrer, darfVerwalten, fahrtEinstellungen, istAdminFahrt } from './fahrer';
import {
  abfahrt,
  addMin,
  belegtSitz,
  bruderImFenster,
  datumText,
  extrakosten,
  freiePlaetze,
  fristen,
  hhmm,
  isoDatum,
  istAktiv,
  kostenParameter,
  minZuZeit,
  naechsterSitz,
  sitzbelegung,
  sitzeFuer,
  tageAddieren,
  unterrichtsende,
  vorname,
  wochentag,
  zeitZuMin,
} from './logic';
import { planeRoute, type RoutenPlan } from './route';
import type { Routing } from './routing';
import { abdeckung, parseIcal, unterrichtsendeProTag } from './ical';

const jetztIso = () => new Date().toISOString();

async function benachrichtigen(be: Backend, userIds: (string | null)[], titel: string, text: string, fahrtId: string | null) {
  const zeilen = [...new Set(userIds.filter(Boolean))].map((user_id) => ({ user_id, titel, text, fahrt_id: fahrtId }));
  if (zeilen.length) await be.einfuegen('benachrichtigung', zeilen);
}

const fahrtText = (f: Fahrt) => `${datumText(f.datum, isoDatum(new Date()), true)} um ${hhmm(f.abfahrtszeit)}`;

// ---------- Anfragen ----------

export async function anfrageEntscheiden(be: Backend, snap: Snapshot, b: Buchung, annehmen: boolean, begruendung: string) {
  const f = snap.fahrten.find((x) => x.id === b.fahrt_id)!;
  const vonFahrt = snap.buchungen.filter((x) => x.fahrt_id === f.id);
  if (annehmen) {
    if (freiePlaetze(f, vonFahrt) === 0) throw new Error('Keine Plätze mehr frei.');
    const sitz = naechsterSitz(f, vonFahrt);
    await be.aendern('buchung', { id: b.id }, { status: 'angenommen', sitzplatz: sitz, entschieden_am: jetztIso(), begruendung: begruendung || null, warteliste_position: null });
    await benachrichtigen(be, [b.user_id], 'Einsteigen bitte!', `Deine Mitfahrt am ${fahrtText(f)} ist zugesagt.${begruendung ? ` „${begruendung}“` : ''}`, f.id);
    // Umweg und Kosten sofort neu aufteilen (z. B. mehrere zum selben Ziel teilen sich den Umweg)
    const nachher = { ...snap, buchungen: snap.buchungen.map((x) => (x.id === b.id ? { ...x, status: 'angenommen' as const, sitzplatz: sitz } : x)) };
    try {
      await kostenAktualisieren(be, nachher, f, false);
    } catch (err) {
      console.warn('Kosten aufteilen fehlgeschlagen', err);
    }
  } else {
    await be.aendern('buchung', { id: b.id }, { status: 'abgelehnt', entschieden_am: jetztIso(), begruendung: begruendung || null, warteliste_position: null });
    await benachrichtigen(be, [b.user_id], 'Diesmal leider nicht', `Für ${fahrtText(f)} klappt es leider nicht.${begruendung ? ` „${begruendung}“` : ''}`, f.id);
  }
  await be.plaetzeAktualisieren(f.id);
}

/** Ablehnung rückgängig machen: Die Anfrage ist wieder offen (oder auf der Warteliste, wenn das Auto voll ist). */
export async function ablehnungZuruecknehmen(be: Backend, snap: Snapshot, b: Buchung) {
  const f = snap.fahrten.find((x) => x.id === b.fahrt_id)!;
  const vonFahrt = snap.buchungen.filter((x) => x.fahrt_id === f.id);
  if (vonFahrt.some((x) => x.user_id === b.user_id && x.id !== b.id && istAktiv(x))) {
    throw new Error('Diese Person hat für die Fahrt schon eine andere offene Anfrage.');
  }
  const voll = freiePlaetze(f, vonFahrt) === 0;
  await be.aendern('buchung', { id: b.id }, { status: voll ? 'warteliste' : 'ausstehend', entschieden_am: null, begruendung: null, warteliste_position: null });
  await benachrichtigen(
    be,
    [b.user_id],
    'Doch noch eine Chance!',
    voll
      ? `Deine Anfrage für ${fahrtText(f)} steht wieder auf der Warteliste.`
      : `Deine Anfrage für ${fahrtText(f)} ist wieder offen – der Fahrer entscheidet neu.`,
    f.id,
  );
  await be.plaetzeAktualisieren(f.id);
  return true;
}

/** Rückfrage an den Mitfahrer: Anfrage bleibt offen, er kann sie in der App ändern. */
export async function rueckfrageSenden(be: Backend, snap: Snapshot, b: Buchung, text: string) {
  const f = snap.fahrten.find((x) => x.id === b.fahrt_id)!;
  const t = text.trim().slice(0, 300);
  if (!t) return false;
  await be.aendern('buchung', { id: b.id }, { rueckfrage: t, rueckfrage_am: jetztIso() });
  await benachrichtigen(be, [b.user_id], 'Nachricht vom Fahrer', `Zu deiner Anfrage für ${fahrtText(f)}: „${t}“ – du kannst deine Anfrage in der App ändern.`, f.id);
  return true;
}

// ---------- Fahrten ----------

export function neueFahrt(e: Einstellungen, datum: string, zeit: string, extra: Partial<Fahrt> = {}): Partial<Fahrt> {
  const auto = standardAuto(e);
  return {
    datum,
    abfahrtszeit: zeit,
    plaetze_gesamt: auto.plaetze,
    auto_id: null, // leer = fährt mit dem Standardauto
    bruder_faehrt_mit: false,
    bruder_manuell_gesetzt: false,
    status: 'geplant',
    quelle: 'manuell',
    ...fristen({ datum, abfahrtszeit: zeit }, e),
    ...extra,
  };
}

/** Wie viele Plätze einer Fahrt sind schon fest belegt (Zusagen + Bruder)? */
export function belegtePlaetze(snap: Snapshot, f: Fahrt) {
  return snap.buchungen.filter((b) => b.fahrt_id === f.id && belegtSitz(b)).length + (f.bruder_faehrt_mit ? 1 : 0);
}

/** Anderes Auto für eine Fahrt. Geht nur, wenn alle Zusagen (und der Bruder) hineinpassen. */
export async function fahrtAutoSetzen(be: Backend, snap: Snapshot, f: Fahrt, auto: Auto) {
  const belegt = belegtePlaetze(snap, f);
  if (belegt > auto.plaetze) {
    throw new Error(`In „${auto.name}“ sind nur ${auto.plaetze} Plätze – für diese Fahrt gibt es schon ${belegt} Zusagen${f.bruder_faehrt_mit ? ' (mit Bruder)' : ''}.`);
  }
  await be.aendern('fahrt', { id: f.id }, { auto_id: auto.id, plaetze_gesamt: auto.plaetze });
  await be.plaetzeAktualisieren(f.id);
}

/**
 * Nach geänderten Einstellungen: kommende Fahrten anpassen (Fristen, Auto und Sitzanzahl).
 * Gibt die Tage zurück, an denen schon zu viele Zusagen für weniger Sitze vorliegen (dort bleibt alles).
 */
export async function kommendeFahrtenAnpassen(
  be: Backend,
  snap: Snapshot,
  e: Einstellungen,
  meine: (f: Fahrt) => boolean,
  was: { fristen: boolean; autos: boolean },
): Promise<string[]> {
  const zuVoll: string[] = [];
  if (!was.fristen && !was.autos) return zuVoll;
  const ids = new Set(autoListe(e).map((x) => x.id));
  for (const f of snap.fahrten.filter((x) => meine(x) && (x.status === 'geplant' || x.status === 'vorgeschlagen') && abfahrt(x) > new Date())) {
    const fp: Partial<Fahrt> = was.fristen ? fristen(f, e) : {};
    if (was.autos) {
      if (f.auto_id && !ids.has(f.auto_id)) fp.auto_id = null; // Auto wurde entfernt → Standardauto
      const auto = autoVon(e, { auto_id: fp.auto_id === null ? null : f.auto_id });
      if (f.plaetze_gesamt !== auto.plaetze) {
        const belegt = snap.buchungen.filter((b) => b.fahrt_id === f.id && belegtSitz(b)).length + (f.bruder_faehrt_mit ? 1 : 0);
        if (belegt > auto.plaetze) zuVoll.push(datumText(f.datum));
        else fp.plaetze_gesamt = auto.plaetze;
      }
    }
    if (!Object.keys(fp).length) continue;
    await be.aendern('fahrt', { id: f.id }, fp);
    if (fp.plaetze_gesamt != null) await be.plaetzeAktualisieren(f.id);
  }
  return zuVoll;
}

export async function fahrtBestaetigen(be: Backend, snap: Snapshot, f: Fahrt) {
  await be.aendern('fahrt', { id: f.id }, { status: 'geplant', ...fristen(f, fahrtEinstellungen(snap, f)!) });
}

export async function fahrtVerwerfen(be: Backend, f: Fahrt) {
  await be.aendern('fahrt', { id: f.id }, { status: 'verworfen' });
}

export async function fahrtAbsagen(be: Backend, snap: Snapshot, f: Fahrt, grund: string) {
  await be.aendern('fahrt', { id: f.id }, { status: 'abgesagt', absage_grund: grund || null });
  const betroffen = snap.buchungen.filter((b) => b.fahrt_id === f.id && istAktiv(b));
  await benachrichtigen(be, betroffen.map((b) => b.user_id), 'Fahrt abgesagt', `Die Fahrt am ${fahrtText(f)} fällt leider aus.${grund ? ` Grund: ${grund}` : ''}`, f.id);
}

/** „Später losfahren“: neue Zeit, Fristen passen sich an, alle werden sofort benachrichtigt. */
export async function fahrtVerschieben(be: Backend, snap: Snapshot, f: Fahrt, neueZeit: string) {
  const e = fahrtEinstellungen(snap, f)!;
  const patch: Partial<Fahrt> = { abfahrtszeit: neueZeit, ...fristen({ datum: f.datum, abfahrtszeit: neueZeit }, e) };
  await be.aendern('fahrt', { id: f.id }, patch);
  const betroffen = snap.buchungen.filter((b) => b.fahrt_id === f.id && istAktiv(b));
  const alt = hhmm(f.abfahrtszeit);
  await benachrichtigen(be, betroffen.map((b) => b.user_id), 'Später losfahren', `Neue Abfahrt am ${datumText(f.datum, isoDatum(new Date()), true)}: ${neueZeit} statt ${alt}. Ankunftszeiten verschieben sich entsprechend.`, f.id);
  if (!f.bruder_manuell_gesetzt && snap.admin && istAdminFahrt(f)) {
    const soll = bruderSoll(snap, { ...f, abfahrtszeit: neueZeit });
    if (soll !== f.bruder_faehrt_mit && (!soll || freiePlaetze(f, snap.buchungen) > 0)) {
      await bruderSetzen(be, snap, { ...f, abfahrtszeit: neueZeit }, soll, false);
    }
  }
}

/**
 * „Woanders losfahren“: anderer Startort für diese Fahrt (null = wieder an der Schule).
 * Alle Mitfahrer und die Warteliste werden benachrichtigt, Umwege und Kosten neu aufgeteilt.
 */
export async function fahrtStartSetzen(be: Backend, snap: Snapshot, f: Fahrt, ort: Ort | null) {
  const patch: Partial<Fahrt> = ort
    ? { start_adresse: ort.label.slice(0, 200), start_lat: ort.lat, start_lng: ort.lng }
    : { start_adresse: null, start_lat: null, start_lng: null };
  await be.aendern('fahrt', { id: f.id }, patch);
  const neu = { ...f, ...patch };
  const betroffen = snap.buchungen.filter((b) => b.fahrt_id === f.id && istAktiv(b));
  const wo = ort ? ort.label : fahrtEinstellungen(snap, neu)?.treffpunkt || 'an der Schule';
  await benachrichtigen(be, betroffen.map((b) => b.user_id), 'Anderer Treffpunkt', `Die Fahrt am ${fahrtText(f)} startet ${ort ? 'woanders' : 'wieder an der Schule'}: ${wo}.`, f.id);
  try {
    await kostenAktualisieren(be, { ...snap, fahrten: snap.fahrten.map((x) => (x.id === f.id ? neu : x)) }, neu, false);
  } catch (err) {
    console.warn('Kosten aufteilen fehlgeschlagen', err);
  }
}

export function bruderSoll(snap: Snapshot, f: Pick<Fahrt, 'datum' | 'abfahrtszeit'>): boolean {
  const a = snap.admin!;
  const ende = unterrichtsende('bruder', f.datum, a.stundenplan, a.stundenplanTage, a.quellen);
  return bruderImFenster(f.abfahrtszeit, ende, snap.einstellungen!.bruder_zeitfenster_min);
}

/**
 * Bruder ein-/austragen. Ist die Fahrt voll, muss vorher jemand ausgetragen werden (austragenId).
 * Sitzt jemand auf dem Beifahrersitz, rückt er auf einen freien Rücksitz.
 */
export async function bruderSetzen(be: Backend, snap: Snapshot, f: Fahrt, mit: boolean, manuell: boolean, austragenId?: string) {
  const vonFahrt = snap.buchungen.filter((b) => b.fahrt_id === f.id);
  if (mit && !f.bruder_faehrt_mit) {
    if (freiePlaetze(f, vonFahrt) === 0) {
      if (!austragenId) throw new Error('VOLL_BRUDER');
      const raus = vonFahrt.find((b) => b.id === austragenId)!;
      await be.aendern('buchung', { id: raus.id }, { status: 'abgelehnt', begruendung: 'Mein Bruder fährt doch mit – sorry!', entschieden_am: jetztIso() });
      await benachrichtigen(be, [raus.user_id], 'Platz leider weg', `Für ${fahrtText(f)} brauche ich deinen Platz doch für meinen Bruder. Sorry!`, f.id);
      raus.status = 'abgelehnt';
    }
    const beifahrer = sitzbelegung({ bruder_faehrt_mit: false, plaetze_gesamt: f.plaetze_gesamt }, vonFahrt).beifahrer;
    if (beifahrer && beifahrer.status !== 'abgelehnt') {
      const neu = naechsterSitz({ bruder_faehrt_mit: true, plaetze_gesamt: f.plaetze_gesamt }, vonFahrt.filter((b) => b.id !== beifahrer.id && b.status !== 'abgelehnt'));
      await be.aendern('buchung', { id: beifahrer.id }, { sitzplatz: neu });
    }
  }
  await be.aendern('fahrt', { id: f.id }, { bruder_faehrt_mit: mit, bruder_manuell_gesetzt: manuell });
  await be.plaetzeAktualisieren(f.id);
}

export async function sitzTauschen(be: Backend, f: Fahrt, buchungen: Buchung[], buchungId: string, ziel: Sitz) {
  if (ziel === 'beifahrer' && f.bruder_faehrt_mit) return;
  if (!sitzeFuer(f.plaetze_gesamt).includes(ziel)) return;
  const plan = sitzbelegung(f, buchungen.filter((b) => b.fahrt_id === f.id));
  const wer = buchungen.find((b) => b.id === buchungId);
  if (!wer) return;
  const von = (Object.keys(plan) as Sitz[]).find((s) => plan[s]?.id === buchungId) ?? null;
  const dort = plan[ziel];
  if (dort && dort.id !== buchungId) await be.aendern('buchung', { id: dort.id }, { sitzplatz: von });
  await be.aendern('buchung', { id: buchungId }, { sitzplatz: ziel });
}

export async function abschlussSetzen(be: Backend, b: Buchung, status: 'gefahren' | 'nicht_erschienen') {
  await be.aendern('buchung', { id: b.id }, { status });
}

// ---------- Route und Kosten ----------

export function fahrtHalte(snap: Snapshot, f: Fahrt) {
  return snap.buchungen
    .filter((b) => b.fahrt_id === f.id && belegtSitz(b) && b.ziel_lat != null && b.ziel_lng != null)
    .map((b) => ({ id: b.id, pos: { lat: b.ziel_lat!, lng: b.ziel_lng! } }));
}

export function startZiel(e: Einstellungen | null) {
  if (!e || e.schul_lat == null || e.schul_lng == null || e.heim_lat == null || e.heim_lng == null) return null;
  const start = { lat: e.schul_lat, lng: e.schul_lng };
  const ende = { lat: e.heim_lat, lng: e.heim_lng };
  const ueber = (e.wegpunkte ?? []).filter((w) => w && Number.isFinite(w.lat) && Number.isFinite(w.lng)).map((w) => ({ lat: w.lat, lng: w.lng }));
  /** normale Strecke: Schule, Wegpunkte, Zuhause */
  const weg = [start, ...ueber, ende];
  return { start, ende, ueber, weg };
}

export async function fahrtPlanen(routing: Routing, snap: Snapshot, f: Fahrt): Promise<RoutenPlan | null> {
  const sz = startZiel(fahrtEinstellungen(snap, f));
  if (!sz) return null;
  return planeRoute(routing, sz.weg, fahrtHalte(snap, f));
}

const anders = (a: number | null | undefined, b: number, toleranz = 0.01) => a == null || Math.abs(a - b) > toleranz;

/** Umweg-Anteile, Extrakosten, Fahrzeit und Strecke pro angenommener Buchung aktualisieren. */
/**
 * Umwege und Kosten abgeschlossener Fahrten mit der aktuellen Strecke neu berechnen (z. B. nach dem
 * korrigierten Bahnhof). Verbrauch und Spritpreis bleiben die Werte, die bei der Fahrt galten.
 */
export async function vergangeneNeuBerechnen(be: Backend, snap: Snapshot): Promise<number> {
  let n = 0;
  for (const f of snap.fahrten.filter((x) => x.status === 'abgeschlossen' && darfVerwalten(snap, x))) {
    if (!snap.buchungen.some((b) => b.fahrt_id === f.id && belegtSitz(b))) continue;
    await kostenAktualisieren(be, snap, f, false);
    n++;
  }
  return n;
}

async function kostenAktualisieren(be: Backend, snap: Snapshot, f: Fahrt, abschluss: boolean) {
  const plan = await fahrtPlanen(be.routing, snap, f);
  if (!plan) return;
  const e = fahrtEinstellungen(snap, f)!;
  const p = kostenParameter(abschluss ? null : f, e);
  for (const h of plan.halte) {
    const b = snap.buchungen.find((x) => x.id === h.id)!;
    const neu = {
      umweg_km: Math.round(h.anteilKm * 100) / 100,
      umweg_min: Math.round(h.anteilMin * 10) / 10,
      extrakosten_eur: extrakosten(h.anteilKm, p),
      fahrzeit_min: Math.round(h.ankunftMin * 10) / 10,
      strecke_km: Math.round(h.streckeKm * 10) / 10,
    };
    if (anders(b.umweg_km, neu.umweg_km) || anders(b.extrakosten_eur, neu.extrakosten_eur) || anders(b.fahrzeit_min, neu.fahrzeit_min, 0.5) || anders(b.strecke_km, neu.strecke_km, 0.05)) {
      await be.aendern('buchung', { id: b.id }, neu);
    }
  }
  const basis = { basisdistanz_km: Math.round(plan.basis.km * 10) / 10, basisdauer_min: Math.round(plan.basis.min) };
  const fahrtPatch: Partial<Fahrt> = {};
  if (anders(f.basisdistanz_km, basis.basisdistanz_km, 0.05)) Object.assign(fahrtPatch, basis);
  if (abschluss) Object.assign(fahrtPatch, { verbrauch_l_100km: p.verbrauch, spritpreis_eur: p.spritpreis, verschleiss_eur_km: p.verschleiss });
  if (Object.keys(fahrtPatch).length) await be.aendern('fahrt', { id: f.id }, fahrtPatch);
}

// ---------- Stundenplan ----------

export async function icsDateiImportieren(be: Backend, snap: Snapshot, person: 'ich' | 'bruder', text: string): Promise<string> {
  const termine = parseIcal(text);
  const bereich = abdeckung(termine);
  if (!bereich) throw new Error('In der Datei wurden keine Unterrichtsstunden gefunden.');
  const proTag = unterrichtsendeProTag(termine);
  await be.loeschen('stundenplan_tag', { person });
  const zeilen: StundenplanTag[] = [...proTag.entries()].map(([datum, ende]) => ({ person, datum, unterrichtsende: ende }));
  if (zeilen.length) await be.einfuegen('stundenplan_tag', zeilen);
  const q = snap.admin?.quellen.find((x) => x.person === person);
  await be.einfuegen('stundenplan_quelle', { person, ical_url: q?.ical_url ?? null, zuletzt_importiert: jetztIso(), import_von: bereich.von, import_bis: bereich.bis });
  return `${zeilen.length} Schultage importiert (${bereich.von.split('-').reverse().join('.')} – ${bereich.bis.split('-').reverse().join('.')}).`;
}

export interface StundenplanHinweis {
  fahrtId: string;
  text: string;
  bruderKonflikt?: boolean;
}

/** Hinweise: Stundenplan hat sich nach der Bestätigung geändert, Bruder kommt dazu, obwohl voll. */
export function stundenplanHinweise(snap: Snapshot): StundenplanHinweis[] {
  if (!snap.admin || !snap.einstellungen) return [];
  const a = snap.admin;
  const heute = isoDatum(new Date());
  const hinweise: StundenplanHinweis[] = [];
  for (const f of snap.fahrten) {
    if (!istAdminFahrt(f)) continue; // Stundenplan und Bruder gibt es nur beim Admin
    if (f.datum < heute || !['geplant', 'vorgeschlagen'].includes(f.status)) continue;
    if (f.quelle === 'stundenplan' && f.unterrichtsende_vorschlag) {
      const jetzt = unterrichtsende('ich', f.datum, a.stundenplan, a.stundenplanTage, a.quellen);
      if (jetzt !== f.unterrichtsende_vorschlag) {
        hinweise.push({
          fahrtId: f.id,
          text: jetzt
            ? `Stundenplan geändert: Dein Unterricht endet jetzt um ${jetzt} (statt ${f.unterrichtsende_vorschlag}). Abfahrt anpassen?`
            : `Laut Stundenplan hast du an diesem Tag keinen Unterricht mehr (Entfall?). Fahrt absagen?`,
        });
      }
    }
    if (!f.bruder_manuell_gesetzt && f.status === 'geplant') {
      const soll = bruderSoll(snap, f);
      if (soll && !f.bruder_faehrt_mit && freiePlaetze(f, snap.buchungen) === 0) {
        hinweise.push({ fahrtId: f.id, text: `${snap.einstellungen.bruder_name} hat laut Stundenplan jetzt gleichzeitig aus, aber die Fahrt ist voll. Wen trägst du aus?`, bruderKonflikt: true });
      }
    }
  }
  return hinweise;
}

// ---------- Automatische Pflege beim Öffnen der Admin-Ansicht ----------

const VORSCHAU_TAGE = 14;
const ABSCHLUSS_NACH_MIN = 60;
let laeuft = false;
let zuletzt = 0;

/**
 * Schlägt Fahrten aus dem Stundenplan vor, passt die Bruder-Regel an, schließt vergangene Fahrten ab
 * (Standard: angenommene Mitfahrten zählen als „gefahren“) und aktualisiert Umwege und Kosten.
 * Gibt true zurück, wenn etwas geändert wurde.
 */
export async function synchronisieren(be: Backend, snap: Snapshot, erzwingen = false): Promise<boolean> {
  if (!snap.einstellungen || laeuft) return false;
  if (!snap.admin && !binFahrer(snap)) return false;
  if (!snap.admin) return fahrerPflege(be, snap, erzwingen);
  if (!erzwingen && Date.now() - zuletzt < 60000) return false;
  laeuft = true;
  zuletzt = Date.now();
  let geaendert = false;
  try {
    const e = snap.einstellungen;
    const a = snap.admin;
    const jetzt = new Date();
    const heute = isoDatum(jetzt);

    // 1. Stundenplan automatisch neu laden (WebUntis), höchstens alle 12 Stunden
    {
      const alt = a.quellen.filter((q) => q.ical_url && (!q.zuletzt_importiert || Date.now() - new Date(q.zuletzt_importiert).getTime() > 12 * 3600000));
      if (alt.length) {
        try {
          await be.icalImport();
          geaendert = true;
        } catch (err) {
          console.warn(err);
        }
      }
    }

    // 2. Fahrten für die nächsten Schultage vorschlagen (nur eigene Fahrten zählen, nicht die anderer Fahrer)
    const vorhanden = new Set(snap.fahrten.filter(istAdminFahrt).map((f) => f.datum));
    const neu: Partial<Fahrt>[] = [];
    for (let i = 0; i < VORSCHAU_TAGE; i++) {
      const d = tageAddieren(heute, i);
      if (wochentag(d) > 5 || vorhanden.has(d) || inPause(e, d)) continue;
      const ende = unterrichtsende('ich', d, a.stundenplan, a.stundenplanTage, a.quellen);
      if (!ende) continue;
      const zeit = minZuZeit(zeitZuMin(ende) + Math.min(5, Math.max(0, e.abfahrt_puffer_min)));
      if (d === heute && abfahrt({ datum: d, abfahrtszeit: zeit }) < jetzt) continue;
      const bruderEnde = unterrichtsende('bruder', d, a.stundenplan, a.stundenplanTage, a.quellen);
      neu.push(
        neueFahrt(e, d, zeit, {
          status: 'vorgeschlagen',
          quelle: 'stundenplan',
          unterrichtsende_vorschlag: ende,
          bruder_faehrt_mit: bruderImFenster(zeit, bruderEnde, e.bruder_zeitfenster_min),
        }),
      );
    }
    if (neu.length) {
      await be.einfuegen('fahrt', neu);
      geaendert = true;
    }

    // 3. Bruder-Regel für kommende Fahrten (ohne manuelle Überschreibung)
    for (const f of snap.fahrten) {
      if (!istAdminFahrt(f)) continue;
      if (f.datum < heute || f.bruder_manuell_gesetzt || !['vorgeschlagen', 'geplant'].includes(f.status)) continue;
      if (abfahrt(f) < jetzt) continue;
      const soll = bruderSoll(snap, f);
      if (soll === f.bruder_faehrt_mit) continue;
      if (soll && freiePlaetze(f, snap.buchungen) === 0) continue; // Konflikt → Hinweis in der Oberfläche
      await bruderSetzen(be, snap, f, soll, false);
      geaendert = true;
    }

    if (await fahrtenPflegen(be, snap, () => true)) geaendert = true;

    // 6. Genaue Adressen nach 12 Monaten löschen (einmal pro Monat prüfen)
    const monat = heute.slice(0, 7);
    if (localStorage.getItem('mitfahr:bereinigt') !== monat) {
      await be.adressenBereinigen();
      localStorage.setItem('mitfahr:bereinigt', monat);
    }
  } catch (err) {
    console.warn('Synchronisieren fehlgeschlagen', err);
  } finally {
    laeuft = false;
  }
  return geaendert;
}

/** Für Fahrer (nicht Admin): eigene vergangene Fahrten abschließen, Umwege und Kosten aktuell halten. */
async function fahrerPflege(be: Backend, snap: Snapshot, erzwingen: boolean): Promise<boolean> {
  if (!erzwingen && Date.now() - zuletzt < 60000) return false;
  laeuft = true;
  zuletzt = Date.now();
  try {
    return await fahrtenPflegen(be, snap, (f) => f.fahrer_id === snap.ich.id);
  } catch (err) {
    console.warn('Synchronisieren fehlgeschlagen', err);
    return false;
  } finally {
    laeuft = false;
  }
}

/** Vergangene Fahrten abschließen, Umwege und Kosten der kommenden Fahrten aktuell halten. */
async function fahrtenPflegen(be: Backend, snap: Snapshot, meine: (f: Fahrt) => boolean): Promise<boolean> {
  let geaendert = false;
  const jetzt = new Date();
  const heute = isoDatum(jetzt);
  {
    // 4. Vorschläge von vergangenen Tagen verfallen lassen, vergangene Fahrten abschließen
    for (const f of snap.fahrten.filter(meine)) {
      const vorbei = addMin(abfahrt(f), ABSCHLUSS_NACH_MIN) < jetzt;
      if (!vorbei) continue;
      if (f.status === 'vorgeschlagen') {
        await be.aendern('fahrt', { id: f.id }, { status: 'verworfen' });
        geaendert = true;
      } else if (f.status === 'geplant') {
        await kostenAktualisieren(be, snap, f, true);
        for (const b of snap.buchungen.filter((x) => x.fahrt_id === f.id)) {
          if (b.status === 'angenommen') await be.aendern('buchung', { id: b.id }, { status: 'gefahren' });
          else if (b.status === 'ausstehend' || b.status === 'warteliste') {
            await be.aendern('buchung', { id: b.id }, { status: 'abgelehnt', begruendung: 'Fahrt ist vorbei', warteliste_position: null });
          }
        }
        await be.aendern('fahrt', { id: f.id }, { status: 'abgeschlossen' });
        geaendert = true;
      }
    }

    // 5. Umwege und Kosten der heutigen und kommenden Fahrten aktuell halten
    for (const f of snap.fahrten.filter(meine)) {
      if (f.status !== 'geplant' || f.datum < heute) continue;
      if (addMin(abfahrt(f), ABSCHLUSS_NACH_MIN) < jetzt) continue;
      if (!snap.buchungen.some((b) => b.fahrt_id === f.id && b.status === 'angenommen')) continue;
      await kostenAktualisieren(be, snap, f, false);
    }
  }
  return geaendert;
}

export function sitzName(b: Buchung | null, snap: Snapshot) {
  return b?.user_id ? vorname(snap.personen[b.user_id]?.name) : '';
}

/** Liegt der Tag in der Pause (z. B. Ferien)? Dann schlägt die App keine Fahrt vor. */
export function inPause(e: Pick<Einstellungen, 'pause_von' | 'pause_bis'>, datum: string): boolean {
  return !!e.pause_von && datum >= e.pause_von && (!e.pause_bis || datum <= e.pause_bis);
}
