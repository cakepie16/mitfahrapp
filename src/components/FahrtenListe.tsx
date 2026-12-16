'use client';

import { useState } from 'react';
import { useApp, useSnap } from './AppContext';
import { AdminFahrtKarte } from './AdminFahrt';
import { Leer } from './Ui';
import { abfahrt, addMin } from '@/lib/logic';
import type { Fahrt } from '@/lib/types';

/** Kommende und vergangene Fahrten zum Verwalten (Admin oder Fahrer). */
export function FahrtenListe({ filter, leerText }: { filter: (f: Fahrt) => boolean; leerText: string }) {
  const snap = useSnap();
  const { jetzt } = useApp();
  const [alleVergangenen, setAlleVergangenen] = useState(false);
  const fahrten = snap.fahrten.filter(filter);
  const kommende = fahrten.filter((f) => f.status !== 'verworfen' && addMin(abfahrt(f), 30) > jetzt);
  const vergangen = fahrten.filter((f) => (f.status === 'abgeschlossen' || f.status === 'geplant') && addMin(abfahrt(f), 30) <= jetzt).reverse();
  return (
    <>
      {kommende.length === 0 && <Leer titel="Keine kommenden Fahrten" text={leerText} />}
      {kommende.map((f, i) => (
        <AdminFahrtKarte key={f.id} f={f} offen={i === 0 || (f.status === 'geplant' && snap.buchungen.some((b) => b.fahrt_id === f.id && b.status === 'ausstehend'))} />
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
    </>
  );
}
