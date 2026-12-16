'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useApp, useSnap } from './AppContext';
import { AdressSuche } from './Formular';
import { AutosKarte, Wegpunkte, Zahl, ort } from './EinstellungsTeile';
import { useBestaetigen } from './Ui';
import { autoListe, standardAuto } from '@/lib/auto';
import { fahrerFelder, meinFahrer, mitFahrerWerten } from '@/lib/fahrer';
import { kommendeFahrtenAnpassen } from '@/lib/admin';
import { abfahrt } from '@/lib/logic';
import type { Einstellungen, FahrerDaten, Ort } from '@/lib/types';

/** Startwerte für neue Fahrer: Schule und Standardziel vom Admin, Heimadresse aus dem eigenen Profil. */
function startwerte(e: Einstellungen, ich: { heimadresse: string | null; heim_lat: number | null; heim_lng: number | null }): Partial<FahrerDaten> {
  return {
    heimadresse: ich.heimadresse ?? '',
    heim_lat: ich.heim_lat,
    heim_lng: ich.heim_lng,
    schuladresse: e.schuladresse,
    schul_lat: e.schul_lat,
    schul_lng: e.schul_lng,
    treffpunkt: 'Beim Auto am Schulparkplatz',
    standard_ziel: e.standard_ziel,
    standard_ziel_lat: e.standard_ziel_lat,
    standard_ziel_lng: e.standard_ziel_lng,
    wegpunkte: [],
    standard_verbrauch: 7,
    standard_spritpreis: e.standard_spritpreis,
    verschleiss_aktiv: false,
    verschleiss_eur_km: 0.05,
    max_umweg_km: 10,
    buchungsschluss_min: 5,
    stornoschluss_min: 5,
    kurzfristig_grenze_min: 30,
    plaetze_gesamt: 4,
    auto_modell: null,
    auto_farbe: null,
    autos: [],
    standard_auto_id: null,
  };
}

/**
 * „Fahrer werden“ in den Einstellungen der Mitfahrer: zuerst nur ein Häkchen; angehakt erscheinen
 * die Fahrer-Einstellungen (Orte, Autos, Kosten, Regeln). Der Admin schaltet neue Fahrer frei.
 */
export function FahrerWerden() {
  const { be, aktion, neuLaden, toast } = useApp();
  const snap = useSnap();
  const { frage, element } = useBestaetigen();
  const mf = meinFahrer(snap);
  const [an, setAn] = useState(!!mf);
  const basis = mitFahrerWerten(snap.einstellungen!, mf ?? startwerte(snap.einstellungen!, snap.ich));
  const [e, setE] = useState<Einstellungen>(basis);
  const set = <K extends keyof Einstellungen>(k: K, v: Einstellungen[K]) => setE((x) => ({ ...x, [k]: v }));
  const setOrt = (prefix: 'heim' | 'schul' | 'standard_ziel', feld: 'heimadresse' | 'schuladresse' | 'standard_ziel', o: Ort | null) =>
    setE((x) => ({ ...x, [feld]: o?.label ?? '', [`${prefix}_lat`]: o?.lat ?? null, [`${prefix}_lng`]: o?.lng ?? null }));

  const felder = fahrerFelder(e);
  const geaendert = !mf || JSON.stringify(felder) !== JSON.stringify(fahrerFelder(basis));
  const zahlen = [e.standard_verbrauch, e.standard_spritpreis, e.verschleiss_eur_km, e.max_umweg_km, e.buchungsschluss_min, e.stornoschluss_min, e.kurzfristig_grenze_min];
  const fehlt = [!e.schul_lat && 'Schuladresse', !e.heim_lat && 'Heimadresse', zahlen.some((n) => !Number.isFinite(n)) && 'gültige Zahlen'].filter(Boolean) as string[];

  const speichern = () =>
    aktion(async () => {
      const sa = standardAuto(e);
      const zeile = {
        ...felder,
        autos: autoListe(e).map((x) => ({ ...x, name: x.name.trim() || 'Mein Auto' })),
        standard_auto_id: sa.id,
        plaetze_gesamt: sa.plaetze,
        auto_modell: sa.name.trim() || null,
        auto_farbe: sa.farbe,
        user_id: snap.ich.id,
      };
      await be.einfuegen('fahrer', zeile);
      if (mf?.status === 'aktiv') {
        const zuVoll = await kommendeFahrtenAnpassen(be, snap, { ...e, ...zeile } as Einstellungen, (f) => f.fahrer_id === snap.ich.id, { fristen: true, autos: true });
        if (zuVoll.length) setTimeout(() => toast(`Zu viele Zusagen für weniger Sitze – unverändert: ${zuVoll.join(', ')}`, true), 2500);
      }
    }, mf ? 'Gespeichert' : 'Angemeldet – der Admin schaltet dich frei').then(() => neuLaden());

  const abmelden = async () => {
    const offen = snap.fahrten.some((f) => f.fahrer_id === snap.ich.id && f.status === 'geplant' && abfahrt(f) > new Date());
    if (offen) {
      toast('Du hast noch geplante Fahrten. Sag sie zuerst ab, dann kannst du aufhören.', true);
      return;
    }
    const ok = await frage('Kein Fahrer mehr sein?', <p style={{ margin: 0 }}>Deine Fahrer-Einstellungen und Autos werden gelöscht. Vergangene Fahrten bleiben in der Statistik.</p>, 'Aufhören');
    if (ok) await aktion(() => be.loeschen('fahrer', { user_id: snap.ich.id }), 'Du bist jetzt wieder nur Mitfahrer');
  };

  return (
    <div className="karte stapel">
      <h2 style={{ margin: 0 }}>Fahrer</h2>
      <label className="haken">
        <input
          type="checkbox"
          checked={an}
          onChange={(x) => {
            if (x.target.checked) setAn(true);
            else if (mf) abmelden();
            else setAn(false);
          }}
        />
        <span>Fahrer werden</span>
      </label>

      {an && (
        <>
          {mf?.status === 'beantragt' && <div className="kachel hinweis klein">Deine Anmeldung wartet auf Freischaltung durch den Admin. Du bekommst Bescheid.</div>}
          {mf?.status === 'gesperrt' && <div className="kachel hinweis klein">Dein Fahrer-Konto ist gesperrt. Sprich am besten mit dem Admin.</div>}
          {mf?.status === 'aktiv' && (
            <div className="kachel klein">
              Du bist Fahrer.{' '}
              <Link href="/fahrer" className="fett">
                Zu meinen Fahrten →
              </Link>
            </div>
          )}
          {!mf && <span className="klein leise">Leg fest, wie du fährst. Danach schaltet dich der Admin frei, und du kannst eigene Fahrten anlegen.</span>}

          <h3 style={{ margin: '6px 0 0' }}>Orte</h3>
          <label className="feld">
            Schuladresse (Start)
            <AdressSuche wert={ort(e.schuladresse, e.schul_lat, e.schul_lng)} aendern={(o) => setOrt('schul', 'schuladresse', o)} />
          </label>
          <label className="feld">
            Deine Heimadresse (Ende jeder Fahrt)
            <AdressSuche wert={ort(e.heimadresse, e.heim_lat, e.heim_lng)} aendern={(o) => setOrt('heim', 'heimadresse', o)} />
          </label>
          <Wegpunkte liste={e.wegpunkte ?? []} setzen={(l) => set('wegpunkte', l)} />
          <label className="feld">
            Treffpunkt
            <input type="text" value={e.treffpunkt} onChange={(x) => set('treffpunkt', x.target.value)} maxLength={100} />
          </label>
          <label className="feld">
            Standardziel
            <AdressSuche wert={ort(e.standard_ziel, e.standard_ziel_lat, e.standard_ziel_lng)} aendern={(o) => setOrt('standard_ziel', 'standard_ziel', o)} platzhalter="Bahnhof Marchtrenk" />
          </label>

          <AutosKarte e={e} set={set} eingebettet />

          <h3 style={{ margin: '6px 0 0' }}>Kosten</h3>
          <div className="raster-2">
            <Zahl label="Verbrauch" einheit="l/100 km" schritt={0.1} wert={e.standard_verbrauch} setzen={(n) => set('standard_verbrauch', n)} />
            <Zahl label="Spritpreis" einheit="€/l" schritt={0.01} wert={e.standard_spritpreis} setzen={(n) => set('standard_spritpreis', n)} />
          </div>
          <label className="haken">
            <input type="checkbox" checked={e.verschleiss_aktiv} onChange={(x) => set('verschleiss_aktiv', x.target.checked)} />
            <span>Kilometerpauschale für Verschleiß dazurechnen</span>
          </label>
          {e.verschleiss_aktiv && <Zahl label="Verschleiß" einheit="€/km" schritt={0.01} wert={e.verschleiss_eur_km} setzen={(n) => set('verschleiss_eur_km', n)} />}

          <h3 style={{ margin: '6px 0 0' }}>Regeln</h3>
          <div className="raster-2">
            <Zahl label="Maximaler Umweg" einheit="km" schritt={0.5} wert={e.max_umweg_km} setzen={(n) => set('max_umweg_km', n)} />
            <Zahl label="Buchungsschluss" einheit="Min vorher" wert={e.buchungsschluss_min} setzen={(n) => set('buchungsschluss_min', n)} />
            <Zahl label="Stornoschluss" einheit="Min vorher" wert={e.stornoschluss_min} setzen={(n) => set('stornoschluss_min', n)} />
            <Zahl label="„Kurzfristig abgesagt“ unter" einheit="Min" wert={e.kurzfristig_grenze_min} setzen={(n) => set('kurzfristig_grenze_min', n)} />
          </div>

          {fehlt.length > 0 && <p className="klein rot" style={{ margin: 0 }}>Bitte noch ergänzen: {fehlt.join(', ')}.</p>}
          <button className="knopf rot" disabled={!geaendert || fehlt.length > 0} onClick={speichern}>
            {mf ? 'Fahrer-Einstellungen speichern' : 'Als Fahrer anmelden'}
          </button>
        </>
      )}
      {element}
    </div>
  );
}
