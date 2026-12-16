'use client';

import { useEffect, useState } from 'react';
import { useApp, useSnap } from '@/components/AppContext';
import { AdressSuche, BildAuswahl } from '@/components/Formular';
import { Datenschutz } from '@/components/Willkommen';
import { FahrerWerden } from '@/components/FahrerWerden';
import { useBestaetigen } from '@/components/Ui';
import { IconLautsprecher } from '@/components/Icons';
import { istStumm, setzeStumm } from '@/lib/sound';
import type { Ort } from '@/lib/types';

export default function ProfilSeite() {
  const { be, aktion } = useApp();
  const snap = useSnap();
  const ich = snap.ich;
  const [name, setName] = useState(ich.name ?? '');
  const [bild, setBild] = useState<Blob | null>(null);
  const [adresse, setAdresse] = useState<Ort | null>(ich.heimadresse && ich.heim_lat != null ? { label: ich.heimadresse, lat: ich.heim_lat, lng: ich.heim_lng! } : null);
  const [heimweg, setHeimweg] = useState(ich.heimweg_min_ohne_auto?.toString() ?? '');
  const [stumm, setStumm] = useState(false);
  const [datenschutz, setDatenschutz] = useState(false);
  const { frage, element } = useBestaetigen();
  useEffect(() => setStumm(istStumm()), []);

  const geaendert =
    name !== (ich.name ?? '') || !!bild || adresse?.label !== (ich.heimadresse ?? undefined) || heimweg !== (ich.heimweg_min_ohne_auto?.toString() ?? '');
  const mitfahrer = ich.rolle === 'mitfahrer';

  const speichern = () =>
    aktion(async () => {
      const pfad = bild ? await be.bildHochladen(bild, 'profil') : ich.profilbild_pfad;
      await be.profilSpeichern({
        name: name.trim(),
        profilbild_pfad: pfad,
        heimadresse: adresse?.label ?? ich.heimadresse,
        heim_lat: adresse?.lat ?? ich.heim_lat,
        heim_lng: adresse?.lng ?? ich.heim_lng,
        heimweg_min_ohne_auto: heimweg ? Number(heimweg) : null,
      });
      setBild(null);
    }, 'Gespeichert!');

  const loeschen = async () => {
    const ok = await frage(
      'Konto wirklich löschen?',
      <p style={{ margin: 0 }}>Dein Profil, dein Bild und deine Adressen werden gelöscht. Deine vergangenen Fahrten bleiben nur ohne Namen in der Statistik des Fahrers. Das kann man nicht rückgängig machen.</p>,
      'Endgültig löschen',
    );
    if (ok) await aktion(() => be.kontoLoeschen(), 'Konto gelöscht. Mach’s gut!');
  };

  return (
    <div className="seite stapel">
      <h1>Profil</h1>
      <div className="karte stapel">
        <label className="feld">
          Anzeigename
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
        </label>
        <BildAuswahl bild={snap.meinBild} name={name} gewaehlt={(b) => setBild(b)} hinweis={mitfahrer ? 'Ein neues Bild ersetzt das alte. Bitte mit erkennbarem Gesicht.' : 'Dein Bild auf dem Fahrersitz.'} />
        <label className="feld">
          Heimadresse
          <AdressSuche wert={adresse} aendern={setAdresse} />
        </label>
        {mitfahrer && (
          <label className="feld">
            Heimweg ohne Auto (Minuten)
            <input type="number" inputMode="numeric" min={0} max={300} value={heimweg} onChange={(e) => setHeimweg(e.target.value)} placeholder="z. B. 45 mit dem Bus" />
          </label>
        )}
        <button className="knopf rot" disabled={!geaendert || !name.trim() || (mitfahrer && !adresse)} onClick={speichern}>
          Speichern
        </button>
      </div>

      {mitfahrer && ich.status === 'freigeschaltet' && snap.einstellungen && <FahrerWerden />}

      <div className="karte stapel">
        <div className="reihe-zwischen">
          <div>
            <div className="fett">Hupe beim Start</div>
            <div className="klein leise">Das Auto hupt beim Öffnen der App.</div>
          </div>
          <button
            className={`knopf ${stumm ? '' : 'schwarz'}`}
            onClick={() => {
              setzeStumm(!stumm);
              setStumm(!stumm);
            }}
            aria-pressed={!stumm}
          >
            <IconLautsprecher aus={stumm} /> {stumm ? 'stumm' : 'an'}
          </button>
        </div>
        <div className="reihe-zwischen">
          <div className="klein leise">Angemeldet als {ich.email}</div>
          <button className="knopf" onClick={() => be.abmelden()}>
            Abmelden
          </button>
        </div>
      </div>

      {mitfahrer && (
        <div className="karte weiss stapel">
          <button className="knopf leer" onClick={() => setDatenschutz(!datenschutz)} style={{ alignSelf: 'flex-start' }}>
            {datenschutz ? 'Datenschutz ausblenden' : 'Datenschutz anzeigen'}
          </button>
          {datenschutz && <Datenschutz />}
          {ich.datenschutz_zugestimmt_am && (
            <p className="klein leise" style={{ margin: 0 }}>
              Zugestimmt am {new Date(ich.datenschutz_zugestimmt_am).toLocaleDateString('de-AT')}.
            </p>
          )}
          <button className="knopf" style={{ borderColor: 'var(--rot)', color: 'var(--rot)', alignSelf: 'flex-start' }} onClick={loeschen}>
            Konto und Daten löschen
          </button>
        </div>
      )}
      {element}
    </div>
  );
}
