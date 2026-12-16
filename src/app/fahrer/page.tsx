'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useSnap } from '@/components/AppContext';
import { IconPlus } from '@/components/Icons';
import { Leer } from '@/components/Ui';
import { NeueFahrt } from '@/components/NeueFahrt';
import { FahrtenListe } from '@/components/FahrtenListe';
import { binFahrer, meinFahrer } from '@/lib/fahrer';

/** „Meine Fahrten“ für Fahrer: eigene Fahrten anlegen und Anfragen annehmen oder ablehnen. */
export default function FahrerSeite() {
  const snap = useSnap();
  const [neu, setNeu] = useState(false);
  if (!binFahrer(snap)) {
    const mf = meinFahrer(snap);
    return (
      <div className="seite">
        <Leer
          titel={mf?.status === 'beantragt' ? 'Fast geschafft!' : 'Noch kein Fahrer'}
          text={
            mf?.status === 'beantragt'
              ? 'Deine Anmeldung als Fahrer wartet auf Freischaltung durch den Admin.'
              : mf?.status === 'gesperrt'
                ? 'Dein Fahrer-Konto ist gesperrt.'
                : 'Unter Profil kannst du dich als Fahrer anmelden.'
          }
        >
          <Link className="knopf" href="/profil">
            Zum Profil
          </Link>
        </Leer>
      </div>
    );
  }
  const offen = snap.buchungen.filter((b) => b.status === 'ausstehend' && snap.fahrten.some((f) => f.id === b.fahrt_id && f.fahrer_id === snap.ich.id)).length;
  return (
    <div className="seite stapel">
      <div className="seite-titel">
        <h1>Meine Fahrten</h1>
        <button className="knopf rot" onClick={() => setNeu(true)}>
          <IconPlus /> Fahrt anlegen
        </button>
      </div>
      <div className="reihe-zwischen">
        <span className="klein leise">{offen > 0 ? `${offen} offene Anfrage${offen > 1 ? 'n' : ''}` : 'Keine offenen Anfragen'}</span>
        <span className="reihe" style={{ gap: 12 }}>
          <Link href="/fahrer/statistik" className="fett klein">
            Statistik →
          </Link>
          <Link href="/profil" className="fett klein">
            Einstellungen →
          </Link>
        </span>
      </div>
      <FahrtenListe filter={(f) => f.fahrer_id === snap.ich.id} leerText="Leg deine erste Fahrt an – dann können andere bei dir mitfahren." />
      {neu && <NeueFahrt fahrerId={snap.ich.id} schliessen={() => setNeu(false)} />}
    </div>
  );
}
