'use client';

import { useEffect, useId, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import type { Sitz } from '@/lib/types';
import { initialen, vorname, ALLE_SITZE, SITZ_NAME } from '@/lib/logic';
import { AutoOben, SITZ_POS } from './Auto';

export interface SitzPerson {
  id: string; // Buchungs-ID (bzw. „fahrer“/„bruder“)
  name: string;
  bild: string | null;
  beimAuto?: boolean;
  ich?: boolean;
}

interface Props {
  fahrer: { name: string; bild: string | null };
  bruder: { name: string; bild: string | null } | null;
  sitze: Record<Sitz, SitzPerson | null>;
  tauschen?: (buchungId: string, ziel: Sitz) => void;
  breite?: number;
}

const R = 21;

export function Sitzplan({ fahrer, bruder, sitze, tauschen, breite = 200 }: Props) {
  const uid = useId().replace(/:/g, '');
  const svgRef = useRef<SVGSVGElement>(null);
  const [kaputt, setKaputt] = useState<Record<string, boolean>>({});
  const [zug, setZug] = useState<{ id: string; von: Sitz; x: number; y: number; bewegt: boolean } | null>(null);
  const [auswahl, setAuswahl] = useState<string | null>(null);

  // Wer neu auf einem Sitz landet, hüpft kurz drauf (nicht beim ersten Anzeigen)
  const vorher = useRef<Set<string> | null>(null);
  const [neu, setNeu] = useState<Set<string>>(new Set());
  const belegtIds = ALLE_SITZE.map((s) => sitze[s]?.id).filter(Boolean).join(',');
  useEffect(() => {
    const jetzt = new Set(belegtIds ? belegtIds.split(',') : []);
    if (vorher.current) {
      const dazu = [...jetzt].filter((id) => !vorher.current!.has(id));
      if (dazu.length) {
        setNeu(new Set(dazu));
        const t = setTimeout(() => setNeu(new Set()), 700);
        vorher.current = jetzt;
        return () => clearTimeout(t);
      }
    }
    vorher.current = jetzt;
  }, [belegtIds]);

  const punkt = (e: { clientX: number; clientY: number }) => {
    const svg = svgRef.current!;
    const m = svg.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  };

  const zielSitz = (x: number, y: number): Sitz | null => {
    let best: Sitz | null = null;
    let d = 34;
    for (const s of ALLE_SITZE) {
      if (s === 'beifahrer' && bruder) continue;
      const p = SITZ_POS[s];
      const dist = Math.hypot(p.x - x, p.y - y);
      if (dist < d) {
        d = dist;
        best = s;
      }
    }
    return best;
  };

  const start = (e: RPointerEvent, s: Sitz) => {
    if (!tauschen) return;
    const person = sitze[s];
    if (!person) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const p = punkt(e);
    setZug({ id: person.id, von: s, x: p.x, y: p.y, bewegt: false });
  };
  const bewegen = (e: RPointerEvent) => {
    if (!zug) return;
    const p = punkt(e);
    const pos = SITZ_POS[zug.von];
    setZug({ ...zug, x: p.x, y: p.y, bewegt: zug.bewegt || Math.hypot(p.x - pos.x, p.y - pos.y) > 6 });
  };
  const ende = () => {
    if (!zug || !tauschen) return;
    if (zug.bewegt) {
      const ziel = zielSitz(zug.x, zug.y);
      if (ziel && ziel !== zug.von) tauschen(zug.id, ziel);
      setAuswahl(null);
    } else if (auswahl && auswahl !== zug.id) {
      tauschen(auswahl, zug.von);
      setAuswahl(null);
    } else {
      setAuswahl(auswahl === zug.id ? null : zug.id);
    }
    setZug(null);
  };
  const leerTippen = (s: Sitz) => {
    if (tauschen && auswahl) {
      tauschen(auswahl, s);
      setAuswahl(null);
    }
  };

  const markiertesZiel = zug?.bewegt ? zielSitz(zug.x, zug.y) : null;

  const bildKreis = (key: string, name: string, bild: string | null, x: number, y: number, r = R) => {
    const clip = `${uid}-clip-${key}`;
    return (
      <g>
        <clipPath id={clip}>
          <circle cx={x} cy={y} r={r} />
        </clipPath>
        <circle cx={x} cy={y} r={r} fill="#d2d3d6" />
        {bild && !kaputt[bild] ? (
          <image
            href={bild}
            x={x - r}
            y={y - r}
            width={r * 2}
            height={r * 2}
            clipPath={`url(#${clip})`}
            preserveAspectRatio="xMidYMid slice"
            onError={() => setKaputt((k) => ({ ...k, [bild]: true }))}
          />
        ) : (
          <text x={x} y={y + 5} textAnchor="middle" fontSize="14" fontWeight="700" fill="#111">
            {initialen(name)}
          </text>
        )}
        <circle className="sitz-rand" cx={x} cy={y} r={r} fill="none" stroke="#fff" strokeWidth="3" />
        <circle cx={x} cy={y} r={r + 1.5} fill="none" stroke="#111" strokeWidth="1.5" />
      </g>
    );
  };

  const etikett = (text: string, x: number, y: number, fett = false) => (
    <text x={x} y={y + R + 15} textAnchor="middle" fontSize="12" fontWeight={fett ? 700 : 600} fill="#111" stroke="#fff" strokeWidth="3" paintOrder="stroke">
      {text}
    </text>
  );

  const fp = SITZ_POS.fahrer;
  return (
    <svg
      ref={svgRef}
      className={`sitzplan${tauschen ? ' tauschbar' : ''}`}
      viewBox="0 0 200 340"
      style={{ maxWidth: breite }}
      role="img"
      aria-label={`Sitzplan: ${ALLE_SITZE.map((s) => `${SITZ_NAME[s]} ${s === 'beifahrer' && bruder ? bruder.name : sitze[s]?.name ?? 'frei'}`).join(', ')}`}
      onPointerMove={bewegen}
      onPointerUp={ende}
      onPointerCancel={() => setZug(null)}
    >
      <AutoOben verlaufId={`${uid}-silber`} />
      {/* Fahrersitz */}
      {bildKreis('fahrer', fahrer.name, fahrer.bild, fp.x, fp.y)}
      {etikett(vorname(fahrer.name), fp.x, fp.y)}
      {/* Lenkrad */}
      <path d={`M${fp.x - 12} ${fp.y - 32}a12 6 0 0 1 24 0`} fill="none" stroke="#111" strokeWidth="3" strokeLinecap="round" />

      {ALLE_SITZE.map((s) => {
        const p = SITZ_POS[s];
        if (s === 'beifahrer' && bruder) {
          return (
            <g key={s}>
              {bildKreis('bruder', bruder.name, bruder.bild, p.x, p.y)}
              {etikett(vorname(bruder.name), p.x, p.y)}
            </g>
          );
        }
        const person = sitze[s];
        const gezogen = zug?.bewegt && zug.id === person?.id;
        if (!person) {
          return (
            <g key={s} className={markiertesZiel === s ? 'ziel-markiert' : undefined} onClick={() => leerTippen(s)} style={{ cursor: auswahl ? 'pointer' : undefined }}>
              <circle className="sitz-rand" cx={p.x} cy={p.y} r={R} fill="#fff" stroke="#8a8c92" strokeWidth="2" strokeDasharray="5 4" />
              <text x={p.x} y={p.y + 4} textAnchor="middle" fontSize="11" fontWeight="600" fill="#5b5d63">
                frei
              </text>
            </g>
          );
        }
        return (
          <g
            key={s}
            className={`sitz-person${neu.has(person.id) ? ' huepfen' : ''}${markiertesZiel === s ? ' ziel-markiert' : ''}`}
            onPointerDown={(e) => start(e, s)}
            opacity={gezogen ? 0.35 : 1}
          >
            {bildKreis(person.id, person.name, person.bild, p.x, p.y)}
            {auswahl === person.id && <circle cx={p.x} cy={p.y} r={R + 4} fill="none" stroke="#D62828" strokeWidth="3" />}
            {person.beimAuto && (
              <g>
                <circle cx={p.x + 15} cy={p.y - 15} r="9" fill="#D62828" stroke="#fff" strokeWidth="2" />
                <path d={`M${p.x + 11} ${p.y - 15}l3 3 5-6`} fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
              </g>
            )}
            {etikett(person.ich ? 'Du' : vorname(person.name), p.x, p.y, person.ich)}
          </g>
        );
      })}

      {zug?.bewegt && (() => {
        const person = Object.values(sitze).find((x) => x?.id === zug.id);
        return person ? <g style={{ pointerEvents: 'none' }}>{bildKreis('zug', person.name, person.bild, zug.x, zug.y, R + 3)}</g> : null;
      })()}
    </svg>
  );
}
