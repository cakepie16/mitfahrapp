'use client';

import { useRef, useState } from 'react';
import { useApp, useSnap } from './AppContext';
import { Dialog } from './Ui';
import { fotoVerkleinern } from '@/lib/bild';
import { abfahrt, addMin, vorname } from '@/lib/logic';
import type { Fahrt, FahrtBild, Snapshot } from '@/lib/types';

/** Darf ich zu dieser Fahrt ein Foto hochladen? (Mitfahrer, ab 30 Min vor Abfahrt bis 30 Tage danach) */
export function kannFotoHochladen(snap: Snapshot, f: Fahrt, jetzt = new Date()): boolean {
  if (f.status !== 'geplant' && f.status !== 'abgeschlossen') return false;
  const dabei = snap.buchungen.some((b) => b.fahrt_id === f.id && b.user_id === snap.ich.id && (b.status === 'angenommen' || b.status === 'gefahren'));
  if (!dabei) return false;
  const ab = abfahrt(f);
  return jetzt >= addMin(ab, -30) && jetzt <= addMin(ab, 30 * 24 * 60);
}

/**
 * Fotos von der Fahrt: Vorschaubilder aller Fotos (zum Vergrößern antippen) und – für Mitfahrer –
 * eigenes Foto hochladen, ersetzen oder entfernen. Ohne Fotos und ohne Upload-Recht: nichts.
 */
export function FahrtFotos({ f, kompakt = false }: { f: Fahrt; kompakt?: boolean }) {
  const { be, aktion } = useApp();
  const snap = useSnap();
  const eingabe = useRef<HTMLInputElement>(null);
  const [gross, setGross] = useState<FahrtBild | null>(null);
  const [laedt, setLaedt] = useState(false);
  const fotos = snap.fahrtBilder.filter((x) => x.fahrt_id === f.id);
  const meins = fotos.find((x) => x.user_id === snap.ich.id);
  const darf = kannFotoHochladen(snap, f);
  const admin = snap.ich.rolle === 'admin';
  if (!fotos.length && !darf) return null;

  const name = (id: string) => (id === snap.ich.id ? 'Du' : vorname(snap.personen[id]?.name ?? 'Jemand'));

  const hochladen = async (datei: File) => {
    setLaedt(true);
    await aktion(async () => {
      const blob = await fotoVerkleinern(datei);
      await be.fahrtBildHochladen(f.id, blob);
    }, meins ? 'Foto ersetzt' : 'Foto hochgeladen – danke!');
    setLaedt(false);
  };

  return (
    <div className="stapel" style={{ gap: 8, alignItems: kompakt ? 'center' : 'stretch' }}>
      {fotos.length > 0 && (
        <div className="reihe" style={{ gap: 8, flexWrap: 'wrap', justifyContent: kompakt ? 'center' : 'flex-start' }}>
          {fotos.map((x) => (
            <button key={x.user_id} type="button" className="foto-klein" onClick={() => setGross(x)} title={`Foto von ${name(x.user_id)}`}>
              {x.url ? <img src={x.url} alt={`Foto von ${name(x.user_id)}`} /> : <span className="klein leise">…</span>}
              <span className="klein">{name(x.user_id)}</span>
            </button>
          ))}
        </div>
      )}
      {darf && (
        <div className="reihe" style={{ gap: 6, justifyContent: kompakt ? 'center' : 'flex-start' }}>
          <button type="button" className="knopf klein" disabled={laedt} onClick={() => eingabe.current?.click()}>
            📷 {laedt ? 'Lädt hoch …' : meins ? 'Anderes Foto' : 'Foto von der Fahrt hochladen'}
          </button>
          {meins && (
            <button type="button" className="knopf leer klein" disabled={laedt} onClick={() => aktion(() => be.fahrtBildLoeschen(f.id), 'Foto entfernt')}>
              Entfernen
            </button>
          )}
          <input
            ref={eingabe}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const datei = e.target.files?.[0];
              e.target.value = '';
              if (datei) hochladen(datei);
            }}
          />
        </div>
      )}
      <Dialog offen={!!gross} schliessen={() => setGross(null)} titel={gross ? `Foto von ${name(gross.user_id)}` : ''}>
        {gross && (
          <div className="stapel">
            {gross.url && <img src={gross.url} alt={`Foto von ${name(gross.user_id)}`} className="foto-gross" />}
            {admin && gross.user_id !== snap.ich.id && (
              <button
                type="button"
                className="knopf leer klein"
                style={{ alignSelf: 'flex-start' }}
                onClick={() => aktion(() => be.fahrtBildLoeschen(f.id, gross.user_id), 'Foto entfernt').then(() => setGross(null))}
              >
                Foto entfernen
              </button>
            )}
          </div>
        )}
      </Dialog>
    </div>
  );
}
