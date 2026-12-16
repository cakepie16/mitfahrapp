'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useApp, useSnap } from '@/components/AppContext';
import { MitfahrerFahrtKarte } from '@/components/FahrtKarte';
import { FahrtenBewerten } from '@/components/FahrtBewerten';
import { Leer } from '@/components/Ui';
import { AutoSeite } from '@/components/Auto';
import { standardAuto } from '@/lib/auto';
import { abfahrt, addMin } from '@/lib/logic';

export default function FahrtenSeite() {
  const snap = useSnap();
  const { jetzt } = useApp();
  const router = useRouter();
  const admin = snap.ich.rolle === 'admin';
  useEffect(() => {
    if (admin) router.replace('/admin');
  }, [admin, router]);
  if (admin) return null;

  const kommende = snap.fahrten
    .filter((f) => (f.status === 'geplant' || f.status === 'abgesagt') && addMin(abfahrt(f), 30) > jetzt && f.fahrer_id !== snap.ich.id)
    .slice(0, 10);

  return (
    <div className="seite">
      <div className="seite-titel">
        <h1>Hallo {snap.ich.name?.split(' ')[0]}!</h1>
        <span className="leise klein">Wann fährst du mit?</span>
      </div>
      <div className="stapel">
        <FahrtenBewerten />
        {kommende.length === 0 && (
          <Leer bild={<div style={{ maxWidth: 200, margin: '0 auto' }}><AutoSeite raederDrehen={false} farbe={standardAuto(snap.einstellungen).farbe} /></div>} titel="Gerade keine Fahrten geplant" text="Das Auto macht Pause. Schau später nochmal vorbei!" />
        )}
        {kommende.map((f, i) => (
          <MitfahrerFahrtKarte key={f.id} f={f} ersteKarte={i === 0} />
        ))}
      </div>
    </div>
  );
}
