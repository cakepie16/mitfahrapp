'use client';

import { useState } from 'react';
import { useSnap } from '@/components/AppContext';
import { IconPlus } from '@/components/Icons';
import { NeueFahrt } from '@/components/NeueFahrt';
import { FahrtenListe } from '@/components/FahrtenListe';
import { fahrerName } from '@/lib/fahrer';

export default function AdminFahrten() {
  const snap = useSnap();
  const [neu, setNeu] = useState(false);
  // Welche Fahrten: meine (Standard), alle oder die eines bestimmten Fahrers
  const [wer, setWer] = useState<string>('ich');
  const andereFahrer = [...new Set(snap.fahrten.map((f) => f.fahrer_id).filter((x): x is string => !!x))];
  const filter = (f: { fahrer_id?: string | null }) => (wer === 'alle' ? true : wer === 'ich' ? !f.fahrer_id : f.fahrer_id === wer);
  return (
    <div className="seite stapel">
      <div className="seite-titel">
        <h1>Fahrten</h1>
        <button className="knopf rot" onClick={() => setNeu(true)}>
          <IconPlus /> Fahrt anlegen
        </button>
      </div>
      {andereFahrer.length > 0 && (
        <label className="feld" style={{ maxWidth: 320 }}>
          Fahrten von
          <select value={wer} onChange={(x) => setWer(x.target.value)}>
            <option value="ich">mir</option>
            {andereFahrer.map((id) => (
              <option key={id} value={id}>
                {fahrerName(snap, { fahrer_id: id })}
              </option>
            ))}
            <option value="alle">allen Fahrern</option>
          </select>
        </label>
      )}
      <FahrtenListe
        key={wer}
        filter={filter}
        leerText={wer === 'ich' ? 'Trag deinen Stundenplan ein, dann schlägt die App automatisch Fahrten vor.' : 'Dieser Fahrer hat gerade keine kommenden Fahrten.'}
      />
      {neu && <NeueFahrt schliessen={() => setNeu(false)} />}
    </div>
  );
}
