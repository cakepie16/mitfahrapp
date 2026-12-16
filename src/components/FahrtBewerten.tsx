'use client';

import { useApp, useSnap } from './AppContext';
import { FahrtSterne } from './Ui';
import { FahrtFotos } from './FahrtFotos';
import { abfahrt, addMin, datumText, hhmm } from '@/lib/logic';

const FENSTER_TAGE = 14; // so lange nach der Fahrt kann man bewerten (wie in der Datenbank)
const DANKE_STUNDEN = 24; // so lange bleibt eine abgegebene Bewertung sichtbar (zum Ändern)

/** „Wie war die Fahrt?“ – Mitfahrer bewerten ihre letzten Autofahrten mit 4 oder 5 Sternen. */
export function FahrtenBewerten() {
  const { be, aktion, jetzt } = useApp();
  const snap = useSnap();
  const meine = new Map(snap.fahrtBewertungen.filter((b) => b.user_id === snap.ich.id).map((b) => [b.fahrt_id, b]));

  const offen = snap.fahrten
    .filter((f) => {
      if (f.status !== 'geplant' && f.status !== 'abgeschlossen') return false;
      const ab = abfahrt(f);
      if (addMin(ab, 15) > jetzt || addMin(ab, FENSTER_TAGE * 24 * 60) < jetzt) return false;
      if (!snap.buchungen.some((b) => b.fahrt_id === f.id && b.user_id === snap.ich.id && (b.status === 'angenommen' || b.status === 'gefahren'))) return false;
      const bew = meine.get(f.id);
      return !bew || Date.now() - new Date(bew.geaendert_am).getTime() < DANKE_STUNDEN * 3600000;
    })
    .sort((a, b) => abfahrt(b).getTime() - abfahrt(a).getTime())
    .slice(0, 3);

  if (!offen.length) return null;

  return (
    <div className="stapel">
      {offen.map((f) => {
        const bew = meine.get(f.id);
        return (
          <div key={f.id} className="karte stapel" style={{ gap: 8, alignItems: 'center', textAlign: 'center' }}>
            <strong>{bew ? 'Danke für deine Bewertung!' : 'Wie war die Fahrt?'}</strong>
            <span className="klein leise">
              {datumText(f.datum, undefined, true)}, {hhmm(f.abfahrtszeit)}
            </span>
            <FahrtSterne wert={bew?.sterne ?? null} aendern={(n) => aktion(() => be.fahrtBewerten(f.id, n), bew ? 'Bewertung geändert' : 'Danke!')} />
            {!bew && <span className="klein leise">Tippe auf den 4. oder 5. Stern.</span>}
            <FahrtFotos f={f} kompakt />
          </div>
        );
      })}
    </div>
  );
}
