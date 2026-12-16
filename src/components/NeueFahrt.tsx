'use client';

import { useState } from 'react';
import { useApp, useSnap } from './AppContext';
import { Dialog } from './Ui';
import { isoDatum, minZuZeit, unterrichtsende, zeitZuMin, bruderImFenster, hhmm } from '@/lib/logic';
import { neueFahrt } from '@/lib/admin';
import { autoListe, standardAuto } from '@/lib/auto';
import { einstellungenFuer } from '@/lib/fahrer';

/**
 * Zusätzliche Fahrt anlegen. Ohne `fahrerId` für den Admin (mit Stundenplan und Bruder),
 * mit `fahrerId` für einen weiteren Fahrer (Zeit frei wählbar, ohne Bruder).
 */
export function NeueFahrt({ schliessen, fahrerId = null }: { schliessen: () => void; fahrerId?: string | null }) {
  const { be, aktion } = useApp();
  const snap = useSnap();
  const e = einstellungenFuer(snap, fahrerId)!;
  const a = fahrerId ? null : snap.admin ?? null;
  const [datum, setDatum] = useState(isoDatum(new Date()));
  const ende = a ? unterrichtsende('ich', datum, a.stundenplan, a.stundenplanTage, a.quellen) : null;
  // Fahrer: zuletzt verwendete Abfahrtszeit vorschlagen
  const letzte = fahrerId ? [...snap.fahrten].reverse().find((f) => f.fahrer_id === fahrerId)?.abfahrtszeit : null;
  const [zeit, setZeit] = useState(ende ? minZuZeit(zeitZuMin(ende) + e.abfahrt_puffer_min) : letzte ? hhmm(letzte) : '13:00');
  const bruderEnde = a ? unterrichtsende('bruder', datum, a.stundenplan, a.stundenplanTage, a.quellen) : null;
  const bruder = a ? bruderImFenster(zeit, bruderEnde, e.bruder_zeitfenster_min) : false;
  const autos = autoListe(e);
  const [autoId, setAutoId] = useState(standardAuto(e).id);
  const auto = autos.find((x) => x.id === autoId) ?? standardAuto(e);
  const eigene = (f: { fahrer_id?: string | null }) => (f.fahrer_id ?? null) === fahrerId;
  const schonDa = snap.fahrten.some((f) => eigene(f) && f.datum === datum && f.status !== 'verworfen' && f.status !== 'abgesagt');
  return (
    <Dialog offen titel={fahrerId ? 'Neue Fahrt' : 'Zusätzliche Fahrt'} schliessen={schliessen}>
      <div className="stapel">
        <label className="feld">
          Datum
          <input type="date" value={datum} min={isoDatum(new Date())} onChange={(x) => setDatum(x.target.value)} />
        </label>
        <label className="feld">
          Abfahrt
          <input type="time" value={zeit} onChange={(x) => setZeit(x.target.value)} />
          {ende && <span className="hilfe">Dein Unterricht endet an dem Tag um {ende}.</span>}
        </label>
        {a && (
          <p className="klein leise" style={{ margin: 0 }}>
            {e.bruder_name}: {bruder ? `hat um ${bruderEnde} aus – fährt automatisch mit.` : 'fährt laut Stundenplan nicht mit.'}
          </p>
        )}
        {autos.length > 1 && (
          <label className="feld">
            Auto
            <select value={auto.id} onChange={(x) => setAutoId(x.target.value)}>
              {autos.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name} ({x.plaetze + 1} Sitze)
                </option>
              ))}
            </select>
          </label>
        )}
        {schonDa && <p className="klein rot" style={{ margin: 0 }}>An diesem Tag hast du schon eine Fahrt.</p>}
        <button
          className="knopf rot"
          disabled={!datum || !zeit}
          onClick={() =>
            aktion(async () => {
              await be.einfuegen(
                'fahrt',
                neueFahrt(e, datum, zeit, {
                  bruder_faehrt_mit: bruder && auto.plaetze > 0,
                  unterrichtsende_vorschlag: ende,
                  ...(fahrerId ? { fahrer_id: fahrerId } : {}),
                  ...(auto.id !== standardAuto(e).id ? { auto_id: auto.id, plaetze_gesamt: auto.plaetze } : {}),
                }),
              );
            }, 'Fahrt angelegt – jetzt buchbar').then(schliessen)
          }
        >
          Anlegen
        </button>
      </div>
    </Dialog>
  );
}
