// Gemeinsame Datentypen der Mitfahr-App (spiegeln die Tabellen in supabase/migrations)

export type Rolle = 'admin' | 'mitfahrer';
export type UserStatus = 'wartend' | 'freigeschaltet' | 'gesperrt' | 'abgelehnt';
export type FahrtStatus = 'vorgeschlagen' | 'geplant' | 'abgesagt' | 'abgeschlossen' | 'verworfen';
export type BuchungStatus =
  | 'warteliste'
  | 'ausstehend'
  | 'angenommen'
  | 'abgelehnt'
  | 'zurueckgezogen'
  | 'kurzfristig_abgesagt'
  | 'gefahren'
  | 'nicht_erschienen';
export type Sitz = 'beifahrer' | 'hinten_links' | 'hinten_mitte' | 'hinten_rechts' | 'dritte_links' | 'dritte_rechts';
export type ZielTyp = 'bahnhof' | 'heimadresse' | 'andere';
export type PersonTyp = 'ich' | 'bruder';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface Profil {
  id: string;
  email: string;
  google_id?: string | null;
  name: string | null;
  profilbild_pfad: string | null;
  heimadresse: string | null;
  heim_lat: number | null;
  heim_lng: number | null;
  heimweg_min_ohne_auto: number | null;
  rolle: Rolle;
  status: UserStatus;
  datenschutz_zugestimmt_am: string | null;
  eltern_zustimmung: boolean | null;
  erstellt_am: string;
}

/** Was andere von einer Person sehen dürfen: Name und Bild. */
export interface Person {
  id: string;
  name: string;
  bild: string | null;
}

export interface Bewertung {
  user_id: string;
  sterne: number;
  notiz: string | null;
  geaendert_am: string;
}

export interface Einstellungen {
  id: number;
  heimadresse: string;
  heim_lat: number | null;
  heim_lng: number | null;
  schuladresse: string;
  schul_lat: number | null;
  schul_lng: number | null;
  treffpunkt: string;
  standard_ziel: string;
  standard_ziel_lat: number | null;
  standard_ziel_lng: number | null;
  standard_verbrauch: number;
  standard_spritpreis: number;
  verschleiss_aktiv: boolean;
  verschleiss_eur_km: number;
  bruder_name: string;
  bruder_bild_pfad: string | null;
  bruder_zeitfenster_min: number;
  max_umweg_km: number;
  gewicht_zuverlaessigkeit: number;
  gewicht_bewertung: number;
  preis_clever_eur: number;
  preis_red_bull_eur: number;
  pfand_eur: number;
  buchungsschluss_min: number;
  stornoschluss_min: number;
  kurzfristig_grenze_min: number;
  abfahrt_puffer_min: number;
  plaetze_gesamt: number;
  wegpunkte?: Ort[] | null; // normale Strecke Schule → Zuhause führt über diese Punkte (in Fahrtrichtung)
  pause_von?: string | null; // keine Fahrten vorschlagen ab diesem Tag (YYYY-MM-DD) …
  pause_bis?: string | null; // … bis einschließlich diesem Tag (leer = bis auf Weiteres)
  auto_modell?: string | null; // z. B. „VW Golf“ (freiwillig)
  auto_farbe?: string | null; // Lackfarbe #rrggbb (freiwillig, ohne = silbergrau)
  autos?: Auto[] | null; // alle Autos des Fahrers (leer = ein Auto aus plaetze_gesamt/auto_modell/auto_farbe)
  standard_auto_id?: string | null;
}

/** Ein Auto des Fahrers. plaetze = Plätze für Mitfahrer (Sitze ohne Fahrer). */
export interface Auto {
  id: string;
  name: string; // z. B. „VW Golf“ oder „Mamas Auto“
  farbe: string | null; // #rrggbb, ohne = silbergrau
  plaetze: number;
}

export interface Fahrt {
  id: string;
  datum: string; // YYYY-MM-DD
  abfahrtszeit: string; // HH:MM
  plaetze_gesamt: number;
  auto_id?: string | null; // mit welchem Auto (leer = Standardauto)
  fahrer_id?: string | null; // wer fährt (leer = der Admin)
  start_adresse?: string | null; // woanders losfahren (leer = an der Schule)
  start_lat?: number | null;
  start_lng?: number | null;
  bruder_faehrt_mit: boolean;
  bruder_manuell_gesetzt: boolean;
  buchungsschluss: string | null; // ISO
  stornoschluss: string | null; // ISO
  status: FahrtStatus;
  verbrauch_l_100km: number | null;
  spritpreis_eur: number | null;
  verschleiss_eur_km: number | null;
  basisdistanz_km: number | null;
  basisdauer_min: number | null;
  unterrichtsende_vorschlag: string | null; // HH:MM, Grundlage des Vorschlags
  quelle: 'stundenplan' | 'manuell';
  absage_grund: string | null;
  aktualisiert_am: string;
  erstellt_am: string;
}

export interface Buchung {
  id: string;
  fahrt_id: string;
  user_id: string | null; // null = Konto gelöscht (anonymisierte Statistik)
  status: BuchungStatus;
  sitzplatz: Sitz | null;
  kofferraum?: boolean; // nur ein Scherz: wird im Sitzplan im Kofferraum gezeigt, sitzt aber auf ihrem Platz
  warteliste_position: number | null;
  ziel_lat: number | null;
  ziel_lng: number | null;
  bin_beim_auto_am: string | null;
  erstellt_am: string;
  // Felder unten sind nur für die eigene Buchung bzw. den Admin sichtbar
  ziel_typ?: ZielTyp | null;
  zieladresse?: string | null;
  umweg_km?: number | null;
  umweg_min?: number | null;
  extrakosten_eur?: number | null;
  fahrzeit_min?: number | null;
  strecke_km?: number | null;
  nachricht?: string | null;
  begruendung?: string | null;
  entschieden_am?: string | null;
  storniert_am?: string | null;
  storno_minuten_vor_abfahrt?: number | null;
  rueckfrage?: string | null; // Nachricht des Fahrers zu einer offenen Anfrage
  rueckfrage_am?: string | null;
  geaendert_am?: string | null; // wann der Mitfahrer die Anfrage zuletzt geändert hat
}

export interface Benachrichtigung {
  id: string;
  user_id: string;
  titel: string;
  text: string;
  fahrt_id: string | null;
  gelesen: boolean;
  erstellt_am: string;
}

export interface StundenplanEintrag {
  id: string;
  person: PersonTyp;
  wochentag: number; // 1 = Montag … 5 = Freitag
  unterrichtsende: string; // HH:MM
  gueltig_ab: string | null;
  gueltig_bis: string | null;
}

/** Unterrichtsende an einem konkreten Tag (aus dem WebUntis-iCal-Import). */
export interface StundenplanTag {
  id?: string;
  person: PersonTyp;
  datum: string;
  unterrichtsende: string; // HH:MM
}

export interface StundenplanQuelle {
  person: PersonTyp;
  ical_url: string | null;
  zuletzt_importiert: string | null;
  import_von: string | null; // erster importierter Tag
  import_bis: string | null; // letzter importierter Tag
}

export interface AdminDaten {
  profile: Profil[];
  bewertungen: Record<string, Bewertung>;
  stundenplan: StundenplanEintrag[];
  stundenplanTage: StundenplanTag[];
  quellen: StundenplanQuelle[];
}

export interface Snapshot {
  ich: Profil;
  meinBild: string | null;
  einstellungen: Einstellungen | null;
  fahrten: Fahrt[];
  buchungen: Buchung[];
  personen: Record<string, Person>;
  fahrerId: string | null;
  bruderBild: string | null;
  benachrichtigungen: Benachrichtigung[];
  fahrtBewertungen: FahrtBewertung[]; // Mitfahrer: die eigenen; Fahrer: die ihrer Fahrten; Admin: alle
  fahrtBilder: FahrtBild[]; // Fotos der Fahrten, bei denen man dabei war bzw. die man fährt
  fahrer: FahrerDaten[]; // weitere Fahrer (Mitfahrer: aktive; eigene Zeile immer; Admin: alle)
  mitfahrerKennzahlen: Record<string, MitfahrerKennzahl>; // für Fahrer: Zuverlässigkeit usw. ihrer Mitfahrer
  admin?: AdminDaten;
}

export type FahrerStatus = 'beantragt' | 'aktiv' | 'gesperrt';

/** Foto eines Mitfahrers von einer Fahrt (eines pro Person und Fahrt) */
export interface FahrtBild {
  fahrt_id: string;
  user_id: string;
  pfad: string;
  erstellt_am: string;
  url: string | null; // signierte Adresse zum Anzeigen
}

/** Fahrer-Einstellungen, die jeder Fahrer selbst festlegt (gleiche Namen wie in Einstellungen) */
export const FAHRER_FELDER = [
  'heimadresse',
  'heim_lat',
  'heim_lng',
  'schuladresse',
  'schul_lat',
  'schul_lng',
  'treffpunkt',
  'standard_ziel',
  'standard_ziel_lat',
  'standard_ziel_lng',
  'wegpunkte',
  'standard_verbrauch',
  'standard_spritpreis',
  'verschleiss_aktiv',
  'verschleiss_eur_km',
  'max_umweg_km',
  'buchungsschluss_min',
  'stornoschluss_min',
  'kurzfristig_grenze_min',
  'plaetze_gesamt',
  'auto_modell',
  'auto_farbe',
  'autos',
  'standard_auto_id',
] as const satisfies readonly (keyof Einstellungen)[];
export type FahrerFeld = (typeof FAHRER_FELDER)[number];

/** Ein weiterer Fahrer (nicht der Admin) mit seinen Einstellungen */
export type FahrerDaten = Pick<Einstellungen, FahrerFeld> & {
  user_id: string;
  status: FahrerStatus;
  beantragt_am: string;
};

export interface MitfahrerKennzahl {
  zuverlaessigkeit: number;
  punkte: number;
  gefahren: number;
}

/** Bewertung einer Autofahrt durch einen Mitfahrer (4 oder 5 Sterne) */
export interface FahrtBewertung {
  fahrt_id: string;
  user_id: string;
  sterne: number;
  erstellt_am: string;
  geaendert_am: string;
}

export interface Ort extends LatLng {
  label: string;
}
