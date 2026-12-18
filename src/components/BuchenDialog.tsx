'use client';

import { useEffect, useState } from 'react';
import type { Buchung, Fahrt, Ort, ZielTyp } from '@/lib/types';
import { datumText, hhmm, km } from '@/lib/logic';
import { einzelUmweg } from '@/lib/route';
import { startZiel } from '@/lib/admin';
import { fahrtEinstellungen, hatEigenenStart } from '@/lib/fahrer';
import { AppFehler, fehlerText } from '@/lib/backend';
import { useApp, useSnap } from './AppContext';
import { Dialog } from './Ui';
import { AdressSuche } from './Formular';
import { RoutenAnsicht } from './Route';

/** Neue Anfrage stellen – oder mit `bearbeiten` eine offene Anfrage ändern (z. B. nach einer Rückfrage des Fahrers). */
export function BuchenDialog({ f, warteliste, schliessen, bearbeiten }: { f: Fahrt; warteliste: boolean; schliessen: () => void; bearbeiten?: Buchung }) {
  const { be, neuLaden, toast } = useApp();
  const snap = useSnap();
  const e = fahrtEinstellungen(snap, f)!;
  const ich = snap.ich;
  const [typ, setTyp] = useState<ZielTyp>(bearbeiten?.ziel_typ ?? 'bahnhof');
  const [andere, setAndere] = useState<Ort | null>(
    bearbeiten?.ziel_typ === 'andere' && bearbeiten.ziel_lat != null && bearbeiten.ziel_lng != null
      ? { label: bearbeiten.zieladresse ?? 'Andere Adresse', lat: bearbeiten.ziel_lat, lng: bearbeiten.ziel_lng }
      : null,
  );
  const [nachricht, setNachricht] = useState(bearbeiten?.nachricht ?? '');
  const [umweg, setUmweg] = useState<{ km: number; min: number; geschaetzt: boolean } | null>(null);
  const [rechnet, setRechnet] = useState(false);
  const [aufWarteliste, setAufWarteliste] = useState(warteliste);
  const [sendet, setSendet] = useState(false);

  const ziel: Ort | null =
    typ === 'bahnhof'
      ? e.standard_ziel_lat != null
        ? { label: e.standard_ziel, lat: e.standard_ziel_lat, lng: e.standard_ziel_lng! }
        : null
      : typ === 'heimadresse'
        ? ich.heim_lat != null
          ? { label: ich.heimadresse ?? 'Heimadresse', lat: ich.heim_lat, lng: ich.heim_lng! }
          : null
        : andere;

  const sz = startZiel(e);
  useEffect(() => {
    setUmweg(null);
    if (!ziel || !sz) return;
    let ab = false;
    setRechnet(true);
    einzelUmweg(be.routing, sz.weg, ziel)
      .then((u) => !ab && setUmweg(u))
      .finally(() => !ab && setRechnet(false));
    return () => {
      ab = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ziel?.lat, ziel?.lng, be]);

  const zuWeit = !!umweg && umweg.km > e.max_umweg_km;

  const senden = async () => {
    if (!ziel || !umweg) return;
    setSendet(true);
    try {
      if (bearbeiten) {
        await be.anfrageAendern(bearbeiten.id, {
          zielTyp: typ,
          zieladresse: ziel.label,
          ziel: { lat: ziel.lat, lng: ziel.lng },
          umwegKm: umweg.km,
          umwegMin: umweg.min,
          nachricht: nachricht.trim(),
        });
        toast('Anfrage geändert – der Fahrer bekommt Bescheid.');
        schliessen();
        neuLaden();
        return;
      }
      await be.anfrageStellen({
        fahrtId: f.id,
        zielTyp: typ,
        zieladresse: ziel.label,
        ziel: { lat: ziel.lat, lng: ziel.lng },
        umwegKm: umweg.km,
        umwegMin: umweg.min,
        nachricht: nachricht.trim(),
        warteliste: aufWarteliste,
      });
      toast(aufWarteliste ? 'Du stehst auf der Warteliste. Daumen drücken!' : 'Anfrage ist raus! Du bekommst Bescheid.');
      schliessen();
      neuLaden();
    } catch (err) {
      if (err instanceof AppFehler && err.code === 'VOLL') setAufWarteliste(true);
      toast(fehlerText(err), true);
    } finally {
      setSendet(false);
    }
  };

  return (
    <Dialog offen titel={bearbeiten ? 'Anfrage ändern' : aufWarteliste ? 'Oh nein, voll. Ab auf die Warteliste?' : 'Mitfahren'} schliessen={schliessen}>
      <div className="stapel">
        <p className="leise" style={{ margin: 0 }}>
          {datumText(f.datum, undefined, true)}, Abfahrt {hhmm(f.abfahrtszeit)} · {hatEigenenStart(f) ? <strong>Start: {e.treffpunkt} (nicht an der Schule)</strong> : e.treffpunkt}
        </p>
        {bearbeiten?.rueckfrage && (
          <div className="kachel hinweis">
            <div className="klein leise">Nachricht vom Fahrer</div>
            „{bearbeiten.rueckfrage}“
          </div>
        )}
        {aufWarteliste && !bearbeiten && (
          <p className="klein" style={{ margin: 0 }}>
            Wird ein Platz frei, rückst du automatisch nach und bekommst Bescheid. Die Reihenfolge legt der Fahrer fest.
          </p>
        )}
        <label className="feld">
          Wohin?
          <select value={typ} onChange={(x) => setTyp(x.target.value as ZielTyp)}>
            <option value="bahnhof">{e.standard_ziel}</option>
            <option value="heimadresse" disabled={ich.heim_lat == null}>
              Meine Heimadresse
            </option>
            <option value="andere">Andere Adresse</option>
          </select>
        </label>
        {typ === 'andere' && <AdressSuche wert={andere} aendern={setAndere} nahe={sz?.ende} autoFocus />}

        <div className={`kachel${zuWeit ? ' hinweis' : ''}`} aria-live="polite" style={zuWeit ? { borderColor: 'var(--rot)' } : undefined}>
          {!ziel ? (
            <span className="leise">Ziel wählen, dann rechnen wir den Umweg aus.</span>
          ) : rechnet || !umweg ? (
            <span className="leise laedt">Umweg wird berechnet …</span>
          ) : zuWeit ? (
            <span className="rot fett">Zu weit – bitte {e.standard_ziel} oder ein näheres Ziel wählen. (+{km(umweg.km)})</span>
          ) : umweg.km === 0 ? (
            <span>
              <strong>Liegt auf der Strecke</strong> – kein Umweg. Perfekt!
            </span>
          ) : (
            <span>
              Umweg für den Fahrer: <strong>+{km(umweg.km)}, +{Math.round(umweg.min)} Min</strong>
              {umweg.geschaetzt && <span className="leise"> (geschätzt)</span>}
            </span>
          )}
        </div>

        {ziel && umweg && !zuWeit && <RoutenAnsicht f={f} vorschau={{ id: 'vorschau', pos: ziel }} vorschauName="Du" />}

        <label className="feld">
          Nachricht an den Fahrer <span className="hilfe">(freiwillig)</span>
          <textarea value={nachricht} onChange={(x) => setNachricht(x.target.value)} maxLength={200} placeholder="z. B. Hab heute Training, wäre super!" />
        </label>

        <button className="knopf rot breit" disabled={!ziel || !umweg || zuWeit || sendet} onClick={senden}>
          {sendet ? 'Sendet …' : bearbeiten ? 'Änderung senden' : aufWarteliste ? 'Auf die Warteliste' : 'Anfrage senden'}
        </button>
      </div>
    </Dialog>
  );
}
