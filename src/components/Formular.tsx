'use client';

// Adresssuche mit Autovervollständigung und Profilbild-Auswahl (quadratisch, 256 × 256 px)
import { useEffect, useRef, useState } from 'react';
import type { LatLng, Ort } from '@/lib/types';
import { useApp } from './AppContext';
import { Avatar } from './Ui';
import { quadratischVerkleinern } from '@/lib/bild';

export function AdressSuche({
  wert,
  aendern,
  nahe,
  platzhalter = 'Straße, Hausnummer, Ort',
  autoFocus,
}: {
  wert: Ort | null;
  aendern: (o: Ort | null) => void;
  nahe?: LatLng | null;
  platzhalter?: string;
  autoFocus?: boolean;
}) {
  const { be } = useApp();
  const [text, setText] = useState(wert?.label ?? '');
  const [treffer, setTreffer] = useState<Ort[]>([]);
  const [sucht, setSucht] = useState(false);
  const [offen, setOffen] = useState(false);
  const nr = useRef(0);

  useEffect(() => setText(wert?.label ?? ''), [wert?.label]);

  useEffect(() => {
    if (!offen || text.trim().length < 3 || text === wert?.label) {
      setTreffer([]);
      return;
    }
    const meine = ++nr.current;
    const t = setTimeout(async () => {
      setSucht(true);
      const r = await be.routing.suche(text, nahe);
      if (meine === nr.current) {
        setTreffer(r);
        setSucht(false);
      }
    }, 350);
    return () => clearTimeout(t);
    // nur die Koordinaten zählen – ein neues Objekt mit gleichem Ort soll nicht neu suchen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, offen, be, nahe?.lat, nahe?.lng, wert?.label]);

  return (
    <div style={{ position: 'relative' }}>
      <input
        type="search"
        value={text}
        placeholder={platzhalter}
        autoFocus={autoFocus}
        autoComplete="off"
        onChange={(e) => {
          setText(e.target.value);
          setOffen(true);
          if (wert) aendern(null);
        }}
        onFocus={() => setOffen(true)}
        onBlur={() => setTimeout(() => setOffen(false), 200)}
        aria-autocomplete="list"
      />
      {offen && (treffer.length > 0 || sucht) && (
        <div
          role="listbox"
          style={{
            position: 'absolute',
            zIndex: 20,
            left: 0,
            right: 0,
            top: 'calc(100% + 4px)',
            background: '#fff',
            border: '1.5px solid var(--silber-dunkel)',
            borderRadius: 14,
            overflow: 'hidden',
            boxShadow: 'var(--schatten)',
          }}
        >
          {sucht && treffer.length === 0 && <div className="klein leise" style={{ padding: 12 }}>Suche …</div>}
          {treffer.map((t, i) => (
            <button
              key={`${t.lat}-${t.lng}-${i}`}
              type="button"
              role="option"
              aria-selected={false}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                aendern(t);
                setText(t.label);
                setOffen(false);
              }}
              style={{ all: 'unset', display: 'block', width: '100%', boxSizing: 'border-box', padding: '10px 14px', cursor: 'pointer', borderTop: i ? '1px solid var(--linie)' : undefined, fontSize: '0.92rem' }}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}
      {offen && !sucht && text.trim().length >= 3 && treffer.length === 0 && text !== wert?.label && (
        <div className="klein leise" style={{ marginTop: 4 }}>Nichts gefunden? Probier es mit Straße + Ort.</div>
      )}
    </div>
  );
}

export function BildAuswahl({ bild, name, gewaehlt, hinweis = 'Bitte ein Bild, auf dem man dein Gesicht erkennt.' }: { bild: string | null; name: string | null; gewaehlt: (b: Blob, vorschau: string) => void; hinweis?: string }) {
  const eingabe = useRef<HTMLInputElement>(null);
  const [vorschau, setVorschau] = useState<string | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  return (
    <div className="reihe">
      <Avatar name={name} bild={vorschau ?? bild} groesse={84} />
      <div className="stapel" style={{ gap: 6, flex: 1, minWidth: 180 }}>
        <button type="button" className="knopf" onClick={() => eingabe.current?.click()}>
          {bild || vorschau ? 'Anderes Bild wählen' : 'Profilbild wählen'}
        </button>
        <span className="klein leise">{hinweis}</span>
        {fehler && <span className="fehler">{fehler}</span>}
      </div>
      <input
        ref={eingabe}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const datei = e.target.files?.[0];
          e.target.value = '';
          if (!datei) return;
          try {
            setFehler(null);
            const klein = await quadratischVerkleinern(datei);
            const url = URL.createObjectURL(klein);
            setVorschau(url);
            gewaehlt(klein, url);
          } catch {
            setFehler('Das Bild konnte nicht gelesen werden.');
          }
        }}
      />
    </div>
  );
}
