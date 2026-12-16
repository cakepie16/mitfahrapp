'use client';

import { useState } from 'react';
import { useApp, useSnap } from '@/components/AppContext';
import { AdminFahrtKarte } from '@/components/AdminFahrt';
import { Dialog, Leer } from '@/components/Ui';
import { IconPlus } from '@/components/Icons';
import { abfahrt, addMin, isoDatum, minZuZeit, unterrichtsende, zeitZuMin, bruderImFenster } from '@/lib/logic';
import { neueFahrt } from '@/lib/admin';
import { autoListe, standardAuto } from '@/lib/auto';

function NeueFahrt({ schliessen }: { schliessen: () => void }) {
  const { be, aktion } = useApp();
  const snap = useSnap();
  const e = snap.einstellungen!;
  const a = snap.admin!;
  const [datum, setDatum] = useState(isoDatum(new Date()));
  const ende = unterrichtsende('ich', datum, a.stundenplan, a.stundenplanTage, a.quellen);
  const [zeit, setZeit] = useState(ende ? minZuZeit(zeitZuMin(ende) + e.abfahrt_puffer_min) : '13:00');
  const bruderEnde = unterrichtsende('bruder', datum, a.stundenplan, a.stundenplanTage, a.quellen);
  const bruder = bruderImFenster(zeit, bruderEnde, e.bruder_zeitfenster_min);
  const autos = autoListe(e);
  const [autoId, setAutoId] = useState(standardAuto(e).id);
  const auto = autos.find((x) => x.id === autoId) ?? standardAuto(e);
  const schonDa = snap.fahrten.some((f) => f.datum === datum && f.status !== 'verworfen' && f.status !== 'abgesagt');
  return (
    <Dialog offen titel="Zusätzliche Fahrt" schliessen={schliessen}>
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
        <p className="klein leise" style={{ margin: 0 }}>
          {e.bruder_name}: {bruder ? `hat um ${bruderEnde} aus – fährt automatisch mit.` : 'fährt laut Stundenplan nicht mit.'}
        </p>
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
        {schonDa && <p className="klein rot" style={{ margin: 0 }}>An diesem Tag gibt es schon eine Fahrt.</p>}
        <button
          className="knopf rot"
          disabled={!datum || !zeit}
          onClick={() =>
            aktion(async () => {
              await be.einfuegen('fahrt', neueFahrt(e, datum, zeit, { bruder_faehrt_mit: bruder && auto.plaetze > 0, unterrichtsende_vorschlag: ende, ...(auto.id !== standardAuto(e).id ? { auto_id: auto.id, plaetze_gesamt: auto.plaetze } : {}) }));
            }, 'Fahrt angelegt – jetzt buchbar').then(schliessen)
          }
        >
          Anlegen
        </button>
      </div>
    </Dialog>
  );
}

export default function AdminFahrten() {
  const snap = useSnap();
  const { jetzt } = useApp();
  const [neu, setNeu] = useState(false);
  const [alleVergangenen, setAlleVergangenen] = useState(false);
  const kommende = snap.fahrten.filter((f) => f.status !== 'verworfen' && addMin(abfahrt(f), 30) > jetzt);
  const vergangen = snap.fahrten.filter((f) => (f.status === 'abgeschlossen' || f.status === 'geplant') && addMin(abfahrt(f), 30) <= jetzt).reverse();
  return (
    <div className="seite stapel">
      <div className="seite-titel">
        <h1>Fahrten</h1>
        <button className="knopf rot" onClick={() => setNeu(true)}>
          <IconPlus /> Fahrt anlegen
        </button>
      </div>
      {kommende.length === 0 && <Leer titel="Keine kommenden Fahrten" text="Trag deinen Stundenplan ein, dann schlägt die App automatisch Fahrten vor." />}
      {kommende.map((f, i) => (
        <AdminFahrtKarte key={f.id} f={f} offen={i === 0 || f.status === 'geplant' && snap.buchungen.some((b) => b.fahrt_id === f.id && b.status === 'ausstehend')} />
      ))}
      {vergangen.length > 0 && (
        <>
          <h2 style={{ margin: '10px 0 0' }}>Vergangene Fahrten</h2>
          {vergangen.slice(0, alleVergangenen ? 60 : 5).map((f) => (
            <AdminFahrtKarte key={f.id} f={f} offen={false} />
          ))}
          {!alleVergangenen && vergangen.length > 5 && (
            <button className="knopf leer" onClick={() => setAlleVergangenen(true)}>
              Mehr anzeigen
            </button>
          )}
        </>
      )}
      {neu && <NeueFahrt schliessen={() => setNeu(false)} />}
    </div>
  );
}
