import type { Buchung, LatLng, Profil, Snapshot, UserStatus, ZielTyp } from '../types';
import type { Routing } from '../routing';

export type Tabelle =
  | 'fahrt'
  | 'buchung'
  | 'bewertung'
  | 'einstellungen'
  | 'stundenplan'
  | 'stundenplan_tag'
  | 'stundenplan_quelle'
  | 'benachrichtigung'
  | 'fahrer';

export interface AnfrageDaten {
  fahrtId: string;
  zielTyp: ZielTyp;
  zieladresse: string;
  ziel: LatLng;
  umwegKm: number;
  umwegMin: number;
  nachricht: string;
  warteliste: boolean;
}

export type AnfrageAenderung = Omit<AnfrageDaten, 'fahrtId' | 'warteliste'>;

/** Fehlercodes, die der Server (SQL) meldet */
export type FehlerCode =
  | 'NICHT_FREIGESCHALTET'
  | 'PROFIL_UNVOLLSTAENDIG'
  | 'NICHT_BUCHBAR'
  | 'SCHLUSS'
  | 'DOPPELT'
  | 'VOLL'
  | 'ZU_WEIT'
  | 'NICHT_ERLAUBT'
  | 'NICHT_GEFUNDEN';

export class AppFehler extends Error {
  constructor(public code: FehlerCode | string, nachricht?: string) {
    super(nachricht ?? code);
  }
}

export interface Backend {
  modus: 'supabase';
  routing: Routing;

  // Anmeldung
  sitzung(): Promise<{ userId: string; email: string } | null>;
  beiAuthAenderung(cb: () => void): () => void;
  googleLogin(): Promise<void>;
  abmelden(): Promise<void>;

  // Daten
  laden(): Promise<Snapshot>;
  abonnieren(cb: () => void): () => void;

  // Eigenes Profil
  profilSpeichern(patch: Partial<Profil>): Promise<void>;
  bildHochladen(blob: Blob, zweck: 'profil' | 'bruder'): Promise<string>;
  kontoLoeschen(): Promise<void>;

  // Mitfahrer-Aktionen (serverseitig geprüft)
  anfrageStellen(a: AnfrageDaten): Promise<Buchung>;
  anfrageAendern(buchungId: string, a: AnfrageAenderung): Promise<Buchung>;
  zurueckziehen(buchungId: string): Promise<Buchung>;
  binBeimAuto(buchungId: string, an: boolean): Promise<void>;
  fahrtBewerten(fahrtId: string, sterne: number): Promise<void>;
  fahrtBildHochladen(fahrtId: string, blob: Blob): Promise<void>;
  fahrtBildLoeschen(fahrtId: string, userId?: string): Promise<void>;
  gelesen(ids: string[]): Promise<void>;

  // Admin (Row Level Security erlaubt diese Zugriffe nur dem Admin)
  einfuegen<T = unknown>(t: Tabelle, zeilen: object | object[]): Promise<T[]>;
  aendern(t: Tabelle, filter: Record<string, unknown>, patch: object): Promise<void>;
  loeschen(t: Tabelle, filter: Record<string, unknown>): Promise<void>;
  plaetzeAktualisieren(fahrtId: string): Promise<void>;
  profilStatus(userId: string, status: UserStatus): Promise<void>;
  userLoeschen(userId: string): Promise<void>;
  icalImport(): Promise<string>;
  adressenBereinigen(): Promise<void>;
}

export const FEHLERTEXTE: Record<string, string> = {
  NICHT_FREIGESCHALTET: 'Dein Konto ist noch nicht freigeschaltet.',
  PROFIL_UNVOLLSTAENDIG: 'Bitte ergänze zuerst Profilbild und Heimadresse.',
  NICHT_BUCHBAR: 'Diese Fahrt kann man gerade nicht buchen.',
  SCHLUSS: 'Zu spät – bitte direkt beim Fahrer melden.',
  DOPPELT: 'Du hast für diese Fahrt schon eine Anfrage.',
  VOLL: 'Oh nein, voll. Ab auf die Warteliste?',
  ZU_WEIT: 'Zu weit – bitte Bahnhof Marchtrenk oder ein näheres Ziel wählen.',
  NICHT_ERLAUBT: 'Das darfst du leider nicht.',
  NICHT_GEFUNDEN: 'Nicht gefunden.',
  NUR_GOOGLE: 'Anmeldung ist nur mit Google möglich.',
  ZU_VIELE: 'Zu viele Anfragen auf einmal – bitte morgen wieder.',
};

export function fehlerText(e: unknown): string {
  if (e instanceof AppFehler) return FEHLERTEXTE[e.code] ?? e.message;
  const msg = e instanceof Error ? e.message : String(e);
  for (const code of Object.keys(FEHLERTEXTE)) if (msg.includes(code)) return FEHLERTEXTE[code];
  return msg || 'Da ist etwas schiefgegangen.';
}
