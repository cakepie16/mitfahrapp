'use client';

// Startbildschirm: Ein silbernes Auto fährt von links nach rechts durchs Bild und hupt.
import { useEffect, useRef, useState } from 'react';
import { AutoSeite } from './Auto';
import { IconLautsprecher } from './Icons';
import { hupen, istStumm, setzeStumm, tonBereit } from '@/lib/sound';
import { isoDatum } from '@/lib/logic';

const GESTARTET = 'mitfahr:gestartet';
const LETZTER_START = 'mitfahr:letzter-start';

export function Start({ fertig }: { fertig: () => void }) {
  const [phase, setPhase] = useState<'pruefen' | 'tippen' | 'fahren'>('pruefen');
  const [stumm, setStumm] = useState(false);
  const [dauer, setDauer] = useState(2400);
  const timer = useRef<ReturnType<typeof setTimeout>[]>([]);
  const erledigt = useRef(false);

  const beenden = () => {
    if (erledigt.current) return;
    erledigt.current = true;
    timer.current.forEach(clearTimeout);
    fertig();
  };

  const losfahren = (d: number) => {
    setPhase('fahren');
    try {
      localStorage.setItem(GESTARTET, '1');
      localStorage.setItem(LETZTER_START, isoDatum(new Date()));
    } catch {
      /* */
    }
    timer.current.push(setTimeout(hupen, d * 0.38));
    timer.current.push(setTimeout(beenden, d + 150));
  };

  useEffect(() => {
    setStumm(istStumm());
    // „Bewegung reduzieren“: keine Animation
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      beenden();
      return;
    }
    let ersterStart = true;
    let heuteSchon = false;
    try {
      ersterStart = !localStorage.getItem(GESTARTET);
      heuteSchon = localStorage.getItem(LETZTER_START) === isoDatum(new Date());
    } catch {
      /* */
    }
    const d = heuteSchon ? 1300 : 2400; // kürzere Version bei mehrmaligem Öffnen am selben Tag
    setDauer(d);
    (async () => {
      if (ersterStart) return setPhase('tippen');
      if (istStumm()) return losfahren(d);
      // Browser spielen Ton erst nach einer Berührung ab – ist der Ton noch gesperrt, kurz fragen.
      if (await tonBereit()) losfahren(d);
      else setPhase('tippen');
    })();
    return () => timer.current.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const tippen = async () => {
    if (phase === 'tippen') {
      await tonBereit();
      losfahren(dauer);
    } else if (phase === 'fahren') beenden();
  };

  const tonUmschalten = (e: React.MouseEvent) => {
    e.stopPropagation();
    const neu = !stumm;
    setzeStumm(neu);
    setStumm(neu);
    if (!neu) tonBereit().then((ok) => ok && hupen());
  };

  return (
    <div className="start" onClick={tippen} role="button" tabIndex={0} aria-label={phase === 'tippen' ? 'Tippen zum Losfahren' : 'Startanimation überspringen'} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && tippen()}>
      <button className="knopf rund leer start-ton" onClick={tonUmschalten} aria-label={stumm ? 'Hupe einschalten' : 'Hupe stumm schalten'} title={stumm ? 'Hupe ist stumm' : 'Hupe an'}>
        <IconLautsprecher aus={stumm} />
      </button>
      <div className="start-strasse" />
      {phase === 'tippen' && (
        <div className="start-tippen">
          <AutoSeite className="" raederDrehen={false} />
          <div className="knopf rot" style={{ pointerEvents: 'none' }}>
            Tippen zum Losfahren
          </div>
        </div>
      )}
      {phase === 'fahren' && (
        <>
          <div className="start-auto" style={{ ['--dauer' as string]: `${dauer}ms` }}>
            <AutoSeite />
          </div>
          <div className="start-text">Mitfahren</div>
          <div className="start-ueberspringen">Tippen zum Überspringen</div>
        </>
      )}
    </div>
  );
}
