// Echter Betrieb: Supabase (PostgreSQL + Row Level Security, Auth mit Google, Storage, Edge Functions)
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { AdminDaten, Bewertung, Buchung, Einstellungen, Fahrt, FahrerDaten, FahrtBewertung, FahrtBild, Person, Profil, Snapshot } from '../types';
import { hhmm } from '../logic';
import { edgeRouting, erstelleRouting } from '../routing';
import { AppFehler, type Backend, type Tabelle } from './types';

const BUCKET = 'bilder';
/** Tabellen, bei denen „einfügen“ einen vorhandenen Eintrag ersetzt */
const KONFLIKT: Partial<Record<Tabelle, string>> = { bewertung: 'user_id', stundenplan_quelle: 'person', stundenplan_tag: 'person,datum', fahrer: 'user_id' };
const URL_GUELTIG_S = 60 * 60 * 12;

function pruefe<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new AppFehler(r.error.message.match(/[A-Z_]{4,}/)?.[0] ?? r.error.message, r.error.message);
  return r.data;
}

/** Postgres liefert time als HH:MM:SS und numeric als string – hier vereinheitlichen. */
function fahrtNormal(f: Fahrt): Fahrt {
  return {
    ...f,
    abfahrtszeit: hhmm(f.abfahrtszeit),
    unterrichtsende_vorschlag: f.unterrichtsende_vorschlag ? hhmm(f.unterrichtsende_vorschlag) : null,
    verbrauch_l_100km: f.verbrauch_l_100km == null ? null : Number(f.verbrauch_l_100km),
    spritpreis_eur: f.spritpreis_eur == null ? null : Number(f.spritpreis_eur),
    verschleiss_eur_km: f.verschleiss_eur_km == null ? null : Number(f.verschleiss_eur_km),
    basisdistanz_km: f.basisdistanz_km == null ? null : Number(f.basisdistanz_km),
    basisdauer_min: f.basisdauer_min == null ? null : Number(f.basisdauer_min),
    start_lat: f.start_lat == null ? null : Number(f.start_lat),
    start_lng: f.start_lng == null ? null : Number(f.start_lng),
  };
}

// Der Bahnhof Marchtrenk war früher mit der Ortsmitte eingetragen. Alte Werte (in den
// Einstellungen und in schon gestellten Anfragen) werden auf den echten Bahnhof umgebogen.
const BAHNHOF_ALT = { lat: 48.1909, lng: 14.1127 };
const BAHNHOF_NEU = { lat: 48.19922, lng: 14.09536 };
function istAlterBahnhof(lat: unknown, lng: unknown): boolean {
  return lat != null && lng != null && Math.abs(Number(lat) - BAHNHOF_ALT.lat) < 0.0005 && Math.abs(Number(lng) - BAHNHOF_ALT.lng) < 0.0005;
}

const NUM_BUCHUNG = ['umweg_km', 'umweg_min', 'extrakosten_eur', 'fahrzeit_min', 'strecke_km'] as const;
function buchungNormal(b: Buchung): Buchung {
  const x = { ...b } as Record<string, unknown>;
  for (const k of NUM_BUCHUNG) if (x[k] != null) x[k] = Number(x[k]);
  if (istAlterBahnhof(x.ziel_lat, x.ziel_lng)) {
    x.ziel_lat = BAHNHOF_NEU.lat;
    x.ziel_lng = BAHNHOF_NEU.lng;
  }
  return x as unknown as Buchung;
}

function einstellungenNormal(e: Record<string, unknown>): Einstellungen {
  const x = { ...e };
  for (const [k, v] of Object.entries(x)) {
    if (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v) && !['heimadresse', 'schuladresse', 'treffpunkt', 'standard_ziel', 'bruder_name'].includes(k)) {
      x[k] = Number(v);
    }
  }
  if (istAlterBahnhof(x.standard_ziel_lat, x.standard_ziel_lng)) {
    x.standard_ziel_lat = BAHNHOF_NEU.lat;
    x.standard_ziel_lng = BAHNHOF_NEU.lng;
    if (x.standard_ziel === 'Bahnhof Marchtrenk') x.standard_ziel = 'Bahnhof Marchtrenk (Westbahnstraße 5)';
  }
  return x as unknown as Einstellungen;
}

export function supabaseBackend(url: string, anonKey: string, basePath: string): Backend {
  const sb: SupabaseClient = createClient(url, anonKey, {
    auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true, autoRefreshToken: true },
  });

  const urlCache = new Map<string, { url: string; bis: number }>();
  async function signierteUrls(pfade: (string | null | undefined)[]): Promise<Map<string, string>> {
    const jetzt = Date.now();
    const fehlend = [...new Set(pfade.filter((p): p is string => !!p && !(urlCache.get(p)?.bis! > jetzt + 60000)))];
    if (fehlend.length) {
      const { data } = await sb.storage.from(BUCKET).createSignedUrls(fehlend, URL_GUELTIG_S);
      for (const d of data ?? []) {
        if (d.signedUrl && d.path) urlCache.set(d.path, { url: d.signedUrl, bis: jetzt + URL_GUELTIG_S * 1000 });
      }
    }
    const m = new Map<string, string>();
    for (const p of pfade) if (p && urlCache.has(p)) m.set(p, urlCache.get(p)!.url);
    return m;
  }

  async function uid(): Promise<string> {
    const { data } = await sb.auth.getSession();
    const id = data.session?.user.id;
    if (!id) throw new AppFehler('NICHT_ERLAUBT', 'Nicht angemeldet');
    return id;
  }

  async function ordnerLeeren(ordner: string, ausser?: string) {
    const { data } = await sb.storage.from(BUCKET).list(ordner);
    // nur Dateien – Unterordner wie „fahrten/“ (Fotos von Fahrten) bleiben unberührt
    const weg = (data ?? []).filter((f) => f.id).map((f) => `${ordner}/${f.name}`).filter((p) => p !== ausser);
    if (weg.length) await sb.storage.from(BUCKET).remove(weg);
  }

  const aufruf = async (body: object) => {
    const { data, error } = await sb.functions.invoke('routing', { body });
    if (error) throw error;
    if (data?.fehler) throw new Error(data.fehler);
    return data;
  };

  function filtern<Q extends { eq: Function; in: Function }>(q: Q, filter: Record<string, unknown>): Q {
    let r = q;
    for (const [k, v] of Object.entries(filter)) r = Array.isArray(v) ? r.in(k, v) : r.eq(k, v);
    return r;
  }

  const backend: Backend = {
    modus: 'supabase',
    routing: erstelleRouting(edgeRouting(aufruf)),

    async sitzung() {
      const { data } = await sb.auth.getSession();
      const u = data.session?.user;
      return u ? { userId: u.id, email: u.email ?? '' } : null;
    },
    beiAuthAenderung(cb) {
      const { data } = sb.auth.onAuthStateChange((ereignis) => {
        if (ereignis === 'SIGNED_IN' || ereignis === 'SIGNED_OUT' || ereignis === 'USER_UPDATED') setTimeout(cb, 0);
      });
      return () => data.subscription.unsubscribe();
    },
    async googleLogin() {
      const { error } = await sb.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}${basePath}/`, queryParams: { prompt: 'select_account' } },
      });
      if (error) throw new AppFehler('NICHT_ERLAUBT', error.message);
    },
    async abmelden() {
      await sb.auth.signOut();
    },

    async laden(): Promise<Snapshot> {
      const id = await uid();
      const ich = pruefe(await sb.from('profil').select('*').eq('id', id).single()) as Profil;
      const leer: Snapshot = { ich, meinBild: null, einstellungen: null, fahrten: [], buchungen: [], personen: {}, fahrerId: null, bruderBild: null, benachrichtigungen: [], fahrtBewertungen: [], fahrtBilder: [], fahrer: [], mitfahrerKennzahlen: {} };
      if (ich.status !== 'freigeschaltet') {
        leer.meinBild = (await signierteUrls([ich.profilbild_pfad])).get(ich.profilbild_pfad ?? '') ?? null;
        return leer;
      }
      const admin = ich.rolle === 'admin';
      const [einst, fahrten, buchungen, nachrichten] = await Promise.all([
        sb.from('einstellungen').select('*').eq('id', 1).single(),
        sb.from('fahrt').select('*').order('datum').order('abfahrtszeit'),
        sb.from('buchung').select('*'),
        sb.from('benachrichtigung').select('*').eq('user_id', id).order('erstellt_am', { ascending: false }).limit(50),
      ]);
      // Fahrt-Bewertungen: fehlt die Tabelle noch (Skript 0008 nicht ausgeführt), einfach leer lassen
      const bew = await sb.from('fahrt_bewertung').select('*');
      const fahrtBewertungen = bew.error ? [] : (bew.data as FahrtBewertung[]).map((b) => ({ ...b, sterne: Number(b.sterne) }));
      // Fotos der Fahrten: fehlt die Tabelle noch (Skript 0013 nicht ausgeführt), einfach leer lassen
      const fb = await sb.from('fahrt_bild').select('*').order('erstellt_am');
      const fotoZeilen = fb.error ? [] : (fb.data as Omit<FahrtBild, 'url'>[]);
      // Weitere Fahrer: fehlt die Tabelle noch (Skript 0012 nicht ausgeführt), einfach leer lassen
      const fr = await sb.from('fahrer').select('*');
      const fahrer = fr.error ? [] : (fr.data as Record<string, unknown>[]).map((z) => einstellungenNormal(z) as unknown as FahrerDaten);
      const mitfahrerKennzahlen: Snapshot['mitfahrerKennzahlen'] = {};
      if (!admin && fahrer.some((x) => x.user_id === id && x.status === 'aktiv')) {
        const k = await sb.rpc('mitfahrer_kennzahlen');
        if (!k.error) {
          for (const z of k.data as { user_id: string; zuverlaessigkeit: number; punkte: number; gefahren: number }[]) {
            mitfahrerKennzahlen[z.user_id] = { zuverlaessigkeit: Number(z.zuverlaessigkeit), punkte: Number(z.punkte), gefahren: Number(z.gefahren) };
          }
        }
      }
      const einstellungen = einstellungenNormal(pruefe(einst));
      let alleBuchungen = (pruefe(buchungen) as Buchung[]).map(buchungNormal);

      let personenRoh: { id: string; name: string | null; profilbild_pfad: string | null; rolle: string }[];
      let adminDaten: AdminDaten | undefined;
      if (admin) {
        const [profile, bew, plan, tage, quellen] = await Promise.all([
          sb.from('profil').select('*').order('erstellt_am'),
          sb.from('bewertung').select('*'),
          sb.from('stundenplan').select('*'),
          sb.from('stundenplan_tag').select('*').gte('datum', new Date(Date.now() - 86400000 * 7).toISOString().slice(0, 10)),
          sb.from('stundenplan_quelle').select('*'),
        ]);
        const p = pruefe(profile) as Profil[];
        personenRoh = p;
        adminDaten = {
          profile: p,
          bewertungen: Object.fromEntries((pruefe(bew) as Bewertung[]).map((b) => [b.user_id, b])),
          stundenplan: (pruefe(plan) as AdminDaten['stundenplan']).map((s) => ({ ...s, unterrichtsende: hhmm(s.unterrichtsende) })),
          stundenplanTage: (pruefe(tage) as AdminDaten['stundenplanTage']).map((s) => ({ ...s, unterrichtsende: hhmm(s.unterrichtsende) })),
          quellen: pruefe(quellen) as AdminDaten['quellen'],
        };
      } else {
        const [teilnehmer, personen] = await Promise.all([sb.rpc('fahrt_teilnehmer'), sb.rpc('personen')]);
        personenRoh = pruefe(personen) as typeof personenRoh;
        const eigene = new Set(alleBuchungen.map((b) => b.id));
        const fremde = (pruefe(teilnehmer) as Buchung[]).filter((b) => !eigene.has(b.id));
        alleBuchungen = [...alleBuchungen, ...fremde];
      }

      const urls = await signierteUrls([...personenRoh.map((p) => p.profilbild_pfad), einstellungen.bruder_bild_pfad, ...fotoZeilen.map((x) => x.pfad)]);
      const fahrtBilder: FahrtBild[] = fotoZeilen.map((x) => ({ ...x, url: urls.get(x.pfad) ?? null }));
      const personen: Record<string, Person> = {};
      for (const p of personenRoh) personen[p.id] = { id: p.id, name: p.name ?? '?', bild: p.profilbild_pfad ? urls.get(p.profilbild_pfad) ?? null : null };

      return {
        ich,
        meinBild: personen[id]?.bild ?? null,
        einstellungen,
        fahrten: (pruefe(fahrten) as Fahrt[]).map(fahrtNormal),
        buchungen: alleBuchungen,
        personen,
        fahrerId: personenRoh.find((p) => p.rolle === 'admin')?.id ?? null,
        bruderBild: einstellungen.bruder_bild_pfad ? urls.get(einstellungen.bruder_bild_pfad) ?? null : null,
        benachrichtigungen: pruefe(nachrichten) as Snapshot['benachrichtigungen'],
        fahrtBewertungen,
        fahrtBilder,
        fahrer,
        mitfahrerKennzahlen,
        admin: adminDaten,
      };
    },

    abonnieren(cb) {
      let t: ReturnType<typeof setTimeout> | undefined;
      const spaeter = () => {
        clearTimeout(t);
        t = setTimeout(cb, 400);
      };
      const kanal = sb.channel(`aenderungen-${Math.random().toString(36).slice(2)}`);
      for (const table of ['fahrt', 'buchung', 'benachrichtigung', 'profil', 'fahrer', 'fahrt_bild']) {
        kanal.on('postgres_changes', { event: '*', schema: 'public', table }, spaeter);
      }
      kanal.subscribe();
      // Sicherheitsnetz: alle 60 s neu laden, solange die App sichtbar ist
      const intervall = setInterval(() => document.visibilityState === 'visible' && cb(), 60000);
      return () => {
        clearTimeout(t);
        clearInterval(intervall);
        sb.removeChannel(kanal);
      };
    },

    async profilSpeichern(patch) {
      const id = await uid();
      const { id: _i, rolle: _r, status: _s, email: _e, ...erlaubt } = patch as Profil;
      pruefe(await sb.from('profil').update(erlaubt).eq('id', id));
    },
    async bildHochladen(blob, zweck) {
      const id = await uid();
      const ordner = zweck === 'profil' ? id : 'bruder';
      const pfad = `${ordner}/${zweck}-${Date.now()}.jpg`;
      pruefe(await sb.storage.from(BUCKET).upload(pfad, blob, { contentType: 'image/jpeg', upsert: true }));
      await ordnerLeeren(ordner, pfad); // ein neues Bild ersetzt das alte
      return pfad;
    },
    async kontoLoeschen() {
      const id = await uid();
      await ordnerLeeren(id);
      await ordnerLeeren(`${id}/fahrten`);
      pruefe(await sb.rpc('konto_loeschen'));
      await sb.auth.signOut();
    },

    async anfrageStellen(a) {
      return buchungNormal(
        pruefe(
          await sb.rpc('anfrage_stellen', {
            p_fahrt: a.fahrtId,
            p_ziel_typ: a.zielTyp,
            p_zieladresse: a.zieladresse,
            p_lat: a.ziel.lat,
            p_lng: a.ziel.lng,
            p_umweg_km: Math.round(a.umwegKm * 100) / 100,
            p_umweg_min: Math.round(a.umwegMin * 10) / 10,
            p_nachricht: a.nachricht || null,
            p_warteliste: a.warteliste,
          }),
        ) as Buchung,
      );
    },
    async anfrageAendern(buchungId, a) {
      return buchungNormal(
        pruefe(
          await sb.rpc('anfrage_aendern', {
            p_buchung: buchungId,
            p_ziel_typ: a.zielTyp,
            p_zieladresse: a.zieladresse,
            p_lat: a.ziel.lat,
            p_lng: a.ziel.lng,
            p_umweg_km: Math.round(a.umwegKm * 100) / 100,
            p_umweg_min: Math.round(a.umwegMin * 10) / 10,
            p_nachricht: a.nachricht || null,
          }),
        ) as Buchung,
      );
    },
    async zurueckziehen(buchungId) {
      return buchungNormal(pruefe(await sb.rpc('zurueckziehen', { p_buchung: buchungId })) as Buchung);
    },
    async binBeimAuto(buchungId, an) {
      pruefe(await sb.rpc('bin_beim_auto', { p_buchung: buchungId, p_an: an }));
    },
    async fahrtBildHochladen(fahrtId, blob) {
      const id = await uid();
      const pfad = `${id}/fahrten/${fahrtId}-${Date.now()}.jpg`;
      pruefe(await sb.storage.from(BUCKET).upload(pfad, blob, { contentType: 'image/jpeg' }));
      const r = await sb.rpc('fahrt_bild_setzen', { p_fahrt: fahrtId, p_pfad: pfad });
      if (r.error) {
        await sb.storage.from(BUCKET).remove([pfad]); // Datei wieder weg, wenn der Eintrag nicht klappt
        pruefe(r);
      }
      const alt = r.data as string | null;
      if (alt && alt !== pfad) await sb.storage.from(BUCKET).remove([alt]);
    },
    async fahrtBildLoeschen(fahrtId, userId) {
      const id = userId ?? (await uid()); // fremde Fotos darf nur der Admin löschen (RLS)
      const r = pruefe(await sb.from('fahrt_bild').delete().eq('fahrt_id', fahrtId).eq('user_id', id).select('pfad')) as { pfad: string }[];
      if (r.length) await sb.storage.from(BUCKET).remove(r.map((x) => x.pfad));
    },
    async fahrtBewerten(fahrtId, sterne) {
      pruefe(await sb.rpc('fahrt_bewerten', { p_fahrt: fahrtId, p_sterne: sterne }));
    },
    async gelesen(ids) {
      if (ids.length) pruefe(await sb.from('benachrichtigung').update({ gelesen: true }).in('id', ids));
    },

    async einfuegen<T>(t: Tabelle, zeilen: object | object[]) {
      const konflikt = KONFLIKT[t];
      const q = konflikt ? sb.from(t).upsert(zeilen, { onConflict: konflikt }) : sb.from(t).insert(zeilen);
      // Benachrichtigungen an andere darf der Admin schreiben, aber nicht zurücklesen (RLS) – also ohne Rückgabe
      if (t === 'benachrichtigung') {
        pruefe(await q);
        return [] as T[];
      }
      return pruefe(await q.select()) as T[];
    },
    async aendern(t, filter, patch) {
      pruefe(await filtern(sb.from(t).update(patch), filter));
    },
    async loeschen(t, filter) {
      pruefe(await filtern(sb.from(t).delete(), filter));
    },
    async plaetzeAktualisieren(fahrtId) {
      pruefe(await sb.rpc('plaetze_aktualisieren', { p_fahrt: fahrtId }));
    },
    async profilStatus(userId, status) {
      pruefe(await sb.rpc('profil_status_setzen', { p_user: userId, p_status: status }));
    },
    async userLoeschen(userId) {
      await ordnerLeeren(userId);
      pruefe(await sb.rpc('admin_user_loeschen', { p_user: userId }));
    },
    async icalImport() {
      const { data, error } = await sb.functions.invoke('stundenplan-import', { body: {} });
      if (error) throw new Error('Import fehlgeschlagen – ist die Edge Function „stundenplan-import“ eingerichtet?');
      if (data?.fehler) throw new Error(data.fehler);
      return data?.meldung ?? 'Stundenplan aktualisiert';
    },
    async adressenBereinigen() {
      pruefe(await sb.rpc('adressen_bereinigen'));
    },
  };
  return backend;
}
