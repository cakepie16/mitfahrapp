'use client';

// Erster Login: Datenschutz, Anzeigename, Profilbild (Pflicht) und Heimadresse (Pflicht)
import { useState } from 'react';
import type { Ort, Profil } from '@/lib/types';
import { useApp, useSnap } from './AppContext';
import { AdressSuche, BildAuswahl } from './Formular';
import { fehlerText } from '@/lib/backend';

export function profilVollstaendig(p: Profil) {
  return !!(p.datenschutz_zugestimmt_am && p.name?.trim() && p.profilbild_pfad && p.heimadresse && p.heim_lat != null);
}

export function Datenschutz() {
  return (
    <div className="klein stapel" style={{ gap: 6 }}>
      <p style={{ margin: 0 }}>Kurz und ehrlich – das speichert die App über dich:</p>
      <ul style={{ margin: 0, paddingLeft: 20 }}>
        <li>deinen Namen, deine E-Mail-Adresse (vom Google-Login) und dein Profilbild,</li>
        <li>deine Heimadresse und die Ziele, zu denen du mitfährst,</li>
        <li>deine Fahrten, Absagen und einen Zuverlässigkeitswert.</li>
      </ul>
      <p style={{ margin: 0 }}>
        <strong>Wer sieht was?</strong> Andere Mitfahrer sehen nur deinen Vornamen und dein Bild. Adressen stehen nie als Text da –
        <strong> aber auf der Routenkarte ist dein Halt für alle Mitfahrer sichtbar.</strong> Wenn du deine Heimadresse nicht zeigen willst,
        wähl den Bahnhof Marchtrenk oder eine Adresse in der Nähe als Ziel.
      </p>
      <p style={{ margin: 0 }}>
        Der Fahrer sieht deine Ziele, um die Route zu planen. Profilbilder sind nur für freigeschaltete Mitfahrer sichtbar. Genaue
        Adressen von Fahrten werden nach 12 Monaten gelöscht. Du kannst dein Konto samt Daten jederzeit im Profil selbst löschen.
      </p>
      <p style={{ margin: 0 }}>
        Die Kosten in der Statistik sind nur eine Schätzung zur Info – niemand muss etwas bezahlen.
      </p>
    </div>
  );
}

export function Willkommen() {
  const { be, neuLaden } = useApp();
  const snap = useSnap();
  const ich = snap.ich;
  const [schritt, setSchritt] = useState(ich.datenschutz_zugestimmt_am ? 1 : 0);
  const [zustimmung, setZustimmung] = useState(!!ich.datenschutz_zugestimmt_am);
  const [alter, setAlter] = useState(!!ich.eltern_zustimmung);
  const [name, setName] = useState(ich.name ?? '');
  const [bild, setBild] = useState<Blob | null>(null);
  const [adresse, setAdresse] = useState<Ort | null>(ich.heimadresse && ich.heim_lat != null ? { label: ich.heimadresse, lat: ich.heim_lat, lng: ich.heim_lng! } : null);
  const [heimweg, setHeimweg] = useState(ich.heimweg_min_ohne_auto?.toString() ?? '');
  const [fehler, setFehler] = useState<string | null>(null);
  const [speichert, setSpeichert] = useState(false);

  const fertig = async () => {
    setSpeichert(true);
    setFehler(null);
    try {
      const pfad = bild ? await be.bildHochladen(bild, 'profil') : ich.profilbild_pfad;
      await be.profilSpeichern({
        name: name.trim(),
        profilbild_pfad: pfad,
        heimadresse: adresse!.label,
        heim_lat: adresse!.lat,
        heim_lng: adresse!.lng,
        heimweg_min_ohne_auto: heimweg ? Number(heimweg) : null,
        datenschutz_zugestimmt_am: ich.datenschutz_zugestimmt_am ?? new Date().toISOString(),
        eltern_zustimmung: alter,
      });
      await neuLaden();
    } catch (e) {
      setFehler(fehlerText(e));
    } finally {
      setSpeichert(false);
    }
  };

  return (
    <div className="seite stapel">
      <div>
        <div className="klein leise">Schritt {schritt + 1} von 3</div>
        <h1>{['Hallo! Kurz zum Datenschutz', 'Wer bist du?', 'Wo wohnst du?'][schritt]}</h1>
      </div>

      {schritt === 0 && (
        <div className="karte stapel">
          <Datenschutz />
          <label className="haken">
            <input type="checkbox" checked={zustimmung} onChange={(e) => setZustimmung(e.target.checked)} />
            <span>Ich habe das gelesen und bin einverstanden.</span>
          </label>
          <label className="haken">
            <input type="checkbox" checked={alter} onChange={(e) => setAlter(e.target.checked)} />
            <span>Ich bin mindestens 14 Jahre alt – oder meine Eltern sind einverstanden, dass ich die App nutze.</span>
          </label>
          <button className="knopf rot" disabled={!zustimmung || !alter} onClick={() => setSchritt(1)}>
            Weiter
          </button>
        </div>
      )}

      {schritt === 1 && (
        <div className="karte stapel">
          <label className="feld">
            Anzeigename
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Lena Hofer" maxLength={40} autoFocus />
            <span className="hilfe">Andere sehen nur deinen Vornamen.</span>
          </label>
          <BildAuswahl bild={snap.meinBild} name={name} gewaehlt={(b) => setBild(b)} />
          <div className="reihe-zwischen">
            <button className="knopf leer" onClick={() => setSchritt(0)}>
              Zurück
            </button>
            <button className="knopf rot" disabled={!name.trim() || (!bild && !ich.profilbild_pfad)} onClick={() => setSchritt(2)}>
              Weiter
            </button>
          </div>
        </div>
      )}

      {schritt === 2 && (
        <div className="karte stapel">
          <label className="feld">
            Heimadresse
            <AdressSuche wert={adresse} aendern={setAdresse} autoFocus />
            <span className="hilfe">Damit du beim Buchen „Meine Heimadresse“ wählen kannst. Später im Profil änderbar.</span>
          </label>
          <label className="feld">
            Wie lange brauchst du ohne Auto heim? (Minuten)
            <input type="number" inputMode="numeric" min={0} max={300} value={heimweg} onChange={(e) => setHeimweg(e.target.value)} placeholder="z. B. 45" />
            <span className="hilfe">Freiwillig – damit rechnen wir aus, wie viel Zeit du dir sparst.</span>
          </label>
          {fehler && <p className="fehler">{fehler}</p>}
          <div className="reihe-zwischen">
            <button className="knopf leer" onClick={() => setSchritt(1)}>
              Zurück
            </button>
            <button className="knopf rot" disabled={!adresse || speichert} onClick={fertig}>
              {speichert ? 'Speichert …' : 'Fertig'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
