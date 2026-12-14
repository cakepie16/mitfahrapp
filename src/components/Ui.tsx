'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { initialen } from '@/lib/logic';
import { IconStern } from './Icons';

export function Avatar({ name, bild, groesse = 40, titel }: { name: string | null | undefined; bild: string | null | undefined; groesse?: number; titel?: string }) {
  const [kaputt, setKaputt] = useState(false);
  useEffect(() => setKaputt(false), [bild]);
  const stil = { width: groesse, height: groesse, fontSize: groesse * 0.38 };
  if (bild && !kaputt) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="avatar" src={bild} alt={titel ?? name ?? ''} title={titel ?? name ?? undefined} style={stil} onError={() => setKaputt(true)} />;
  }
  return (
    <span className="avatar" style={stil} title={titel ?? name ?? undefined} role="img" aria-label={name ?? ''}>
      {initialen(name)}
    </span>
  );
}

export function Dialog({ offen, schliessen, titel, children }: { offen: boolean; schliessen: () => void; titel: string; children: ReactNode }) {
  useEffect(() => {
    if (!offen) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && schliessen();
    window.addEventListener('keydown', esc);
    const vorher = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', esc);
      document.body.style.overflow = vorher;
    };
  }, [offen, schliessen]);
  if (!offen || typeof document === 'undefined') return null;
  // Portal: sonst sperrt die Einblend-Animation der Seite den Dialog unter die Navigation
  return createPortal(
    <div className="dialog-hintergrund" onClick={schliessen}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label={titel} onClick={(e) => e.stopPropagation()}>
        <div className="dialog-griff" />
        <h2>{titel}</h2>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** Kleinste wählbare Sternezahl bei der Fahrt-Bewertung – die Sterne darunter sind fest. */
export const FAHRT_STERNE_MIN = 4;

/**
 * Sterne-Leiste für die Fahrt-Bewertung: fünf Sterne, die unteren drei sind immer voll und
 * nicht anklickbar – wählen kann man nur 4 oder 5 Sterne.
 */
export function FahrtSterne({ wert, aendern, groesse = 30 }: { wert: number | null; aendern?: (n: number) => void; groesse?: number }) {
  const fest = FAHRT_STERNE_MIN - 1;
  const w = wert ?? fest;
  return (
    <span className="sterne fahrt-sterne" role="group" aria-label={wert == null ? 'noch nicht bewertet' : `${wert} von 5 Sternen`}>
      {[1, 2, 3, 4, 5].map((n) =>
        aendern && n > fest ? (
          <button key={n} type="button" onClick={() => aendern(n)} aria-label={`${n} Sterne`} aria-pressed={wert === n} title={`${n} Sterne`}>
            <IconStern voll={n <= w} style={{ width: groesse, height: groesse }} />
          </button>
        ) : (
          <span key={n} className={n <= fest ? 'fest' : undefined} aria-hidden="true">
            <IconStern voll={n <= w} style={{ width: groesse, height: groesse }} />
          </span>
        ),
      )}
    </span>
  );
}

export function Sterne({ wert, aendern, groesse = 20 }: { wert: number | null; aendern?: (n: number) => void; groesse?: number }) {
  const w = wert ?? 0;
  return (
    <span className="sterne" aria-label={wert == null ? 'nicht bewertet' : `${w} von 5 Sternen`}>
      {[1, 2, 3, 4, 5].map((n) =>
        aendern ? (
          <button key={n} type="button" onClick={() => aendern(n === w ? n - 1 : n)} aria-label={`${n} Sterne`} title={n === w ? 'Nochmal tippen: einen Stern weniger' : `${n} Sterne`}>
            <IconStern voll={n <= w} style={{ width: groesse, height: groesse }} />
          </button>
        ) : (
          <IconStern key={n} voll={n <= w} style={{ width: groesse, height: groesse }} />
        ),
      )}
    </span>
  );
}

export function Leer({ bild, titel, text, children }: { bild?: ReactNode; titel: string; text?: string; children?: ReactNode }) {
  return (
    <div className="karte weiss mitte" style={{ padding: '28px 20px' }}>
      {bild && <div style={{ marginBottom: 10 }}>{bild}</div>}
      <h3>{titel}</h3>
      {text && <p className="leise">{text}</p>}
      {children}
    </div>
  );
}

export function Laden({ text = 'Einen Moment …' }: { text?: string }) {
  return <p className="leise laedt mitte" style={{ padding: 40 }}>{text}</p>;
}

/** Bestätigen-Dialog als Hook */
export function useBestaetigen() {
  const [zustand, setZustand] = useState<{ titel: string; text: ReactNode; ja: string; rot?: boolean; ok: (v: boolean) => void } | null>(null);
  const frage = (titel: string, text: ReactNode, ja = 'Ja', rot = true) =>
    new Promise<boolean>((ok) => setZustand({ titel, text, ja, rot, ok }));
  const element = (
    <Dialog
      offen={!!zustand}
      titel={zustand?.titel ?? ''}
      schliessen={() => {
        zustand?.ok(false);
        setZustand(null);
      }}
    >
      <div className="stapel">
        <div>{zustand?.text}</div>
        <div className="reihe" style={{ justifyContent: 'flex-end' }}>
          <button
            className="knopf leer"
            onClick={() => {
              zustand?.ok(false);
              setZustand(null);
            }}
          >
            Abbrechen
          </button>
          <button
            className={`knopf ${zustand?.rot ? 'rot' : 'schwarz'}`}
            onClick={() => {
              zustand?.ok(true);
              setZustand(null);
            }}
          >
            {zustand?.ja}
          </button>
        </div>
      </div>
    </Dialog>
  );
  return { frage, element };
}

export function weniger(bewegung = true): boolean {
  if (typeof window === 'undefined') return false;
  return bewegung && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}
