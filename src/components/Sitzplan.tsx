'use client';

import { useEffect, useId, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import type { Sitz } from '@/lib/types';
import { initialen, vorname, sitzeFuer, dritteReihe, SITZ_NAME } from '@/lib/logic';
import { AutoOben, DRITTE_REIHE_PLUS, SITZ_POS } from './Auto';

export interface SitzPerson {
  id: string; // Buchungs-ID (bzw. „fahrer“/„bruder“)
  name: string;
  bild: string | null;
  beimAuto?: boolean;
  ich?: boolean;
  kofferraum?: boolean; // Scherz: wird im Kofferraum gezeigt, sitzt aber auf ihrem Platz
}

interface Props {
  fahrer: { name: string; bild: string | null };
  bruder: { name: string; bild: string | null } | null;
  sitze: Partial<Record<Sitz, SitzPerson | null>>;
  /** Plätze für Mitfahrer (Sitze ohne Fahrer) – bestimmt, welche Sitze das Auto hat */
  plaetze?: number;
  /** Lackfarbe (#rrggbb); ohne = silbergrau */
  farbe?: string | null;
  tauschen?: (buchungId: string, ziel: Sitz) => void;
  /** Scherz-Funktion: Person in den Kofferraum ziehen (rein) bzw. wieder auf ihren Platz (raus) */
  kofferraum?: (buchungId: string, rein: boolean) => void;
  breite?: number;
}

const R = 21;
// Offener Kofferraum hinter dem Auto (nur ein Scherz)
const KOFFER_BASIS = { x: 44, y: 324, b: 112, h: 44 };
const KOFFER_R = 15;
type Ziel = Sitz | 'kofferraum';

export function Sitzplan({ fahrer, bruder, sitze, tauschen, kofferraum, plaetze = 4, farbe, breite = 200 }: Props) {
  const SITZE = sitzeFuer(plaetze);
  const lang = dritteReihe(plaetze);
  const d = lang ? DRITTE_REIHE_PLUS : 0;
  const KOFFER = { ...KOFFER_BASIS, y: KOFFER_BASIS.y + d };
  const uid = useId().replace(/:/g, '');
  const svgRef = useRef<SVGSVGElement>(null);
  const [kaputt, setKaputt] = useState<Record<string, boolean>>({});
  const [zug, setZug] = useState<{ id: string; von: Sitz; ox: number; oy: number; ausKoffer: boolean; x: number; y: number; bewegt: boolean } | null>(null);
  const imKoffer = SITZE.filter((s) => sitze[s]?.kofferraum);
  const kofferPos = (i: number) => ({ x: 100 + (i - (imKoffer.length - 1) / 2) * 34, y: KOFFER.y + KOFFER.h / 2 });
  const kofferZeigen = imKoffer.length > 0 || !!kofferraum;
  const [auswahl, setAuswahl] = useState<string | null>(null);

  // Wer neu auf einem Sitz landet, hüpft kurz drauf (nicht beim ersten Anzeigen)
  const vorher = useRef<Set<string> | null>(null);
  const [neu, setNeu] = useState<Set<string>>(new Set());
  const belegtIds = SITZE.map((s) => sitze[s]?.id).filter(Boolean).join(',');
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

  const zielSitz = (x: number, y: number): Ziel | null => {
    if (kofferraum && x >= KOFFER.x - 8 && x <= KOFFER.x + KOFFER.b + 8 && y >= KOFFER.y - 6 && y <= KOFFER.y + KOFFER.h + 10) return 'kofferraum';
    let best: Sitz | null = null;
    let d = 34;
    for (const s of SITZE) {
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

  const start = (e: RPointerEvent, s: Sitz, ausKoffer = false) => {
    if (!tauschen || (ausKoffer && !kofferraum)) return;
    const person = sitze[s];
    if (!person) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const p = punkt(e);
    setZug({ id: person.id, von: s, ox: p.x, oy: p.y, ausKoffer, x: p.x, y: p.y, bewegt: false });
  };
  const bewegen = (e: RPointerEvent) => {
    if (!zug) return;
    const p = punkt(e);
    setZug({ ...zug, x: p.x, y: p.y, bewegt: zug.bewegt || Math.hypot(p.x - zug.ox, p.y - zug.oy) > 6 });
  };
  const ende = () => {
    if (!zug || !tauschen) return;
    if (zug.bewegt) {
      const ziel = zielSitz(zug.x, zug.y);
      if (ziel === 'kofferraum') {
        if (!zug.ausKoffer) kofferraum?.(zug.id, true);
      } else if (ziel) {
        if (zug.ausKoffer) kofferraum?.(zug.id, false);
        if (ziel !== zug.von) tauschen(zug.id, ziel);
      }
      setAuswahl(null);
    } else if (zug.ausKoffer) {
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
      viewBox={`0 0 200 ${340 + d + (kofferZeigen ? 44 : 0)}`}
      style={{ maxWidth: breite }}
      role="img"
      aria-label={`Sitzplan: ${SITZE.map((s) => `${SITZ_NAME[s]} ${s === 'beifahrer' && bruder ? bruder.name : sitze[s]?.name ?? 'frei'}`).join(', ')}${imKoffer.length ? ` – zum Spaß im Kofferraum: ${imKoffer.map((s) => sitze[s]!.name).join(', ')}` : ''}`}
      onPointerMove={bewegen}
      onPointerUp={ende}
      onPointerCancel={() => setZug(null)}
    >
      {kofferZeigen && (
        <g className={markiertesZiel === 'kofferraum' ? 'ziel-markiert' : undefined}>
          <rect className="sitz-rand" x={KOFFER.x} y={KOFFER.y} width={KOFFER.b} height={KOFFER.h} rx="8" fill="#e8e8ea" stroke="#111" strokeWidth="3" />
          {imKoffer.length === 0 && (
            <text x={100} y={KOFFER.y + KOFFER.h / 2 + 4} textAnchor="middle" fontSize="10" fontWeight="600" fill="#8a8c92">
              hierher ziehen 😄
            </text>
          )}
          <text x={100} y={KOFFER.y + KOFFER.h + 13} textAnchor="middle" fontSize="10" fontWeight="700" fill="#111">
            Kofferraum
          </text>
        </g>
      )}
      <AutoOben verlaufId={`${uid}-lack`} farbe={farbe} lang={lang} />
      {/* Fahrersitz */}
      {bildKreis('fahrer', fahrer.name, fahrer.bild, fp.x, fp.y)}
      {etikett(vorname(fahrer.name), fp.x, fp.y)}
      {/* Lenkrad */}
      <path d={`M${fp.x - 12} ${fp.y - 32}a12 6 0 0 1 24 0`} fill="none" stroke="#111" strokeWidth="3" strokeLinecap="round" />

      {SITZE.map((s) => {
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
            opacity={gezogen || person.kofferraum ? 0.35 : 1}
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

      {imKoffer.map((s, i) => {
        const person = sitze[s]!;
        const p = kofferPos(i);
        const gezogen = zug?.bewegt && zug.id === person.id && zug.ausKoffer;
        return (
          <g key={`koffer-${s}`} className="sitz-person" onPointerDown={(e) => start(e, s, true)} opacity={gezogen ? 0.35 : 1} style={{ cursor: kofferraum ? 'grab' : undefined }}>
            <title>{`${person.ich ? 'Du' : person.name} – zum Spaß im Kofferraum (sitzt eigentlich: ${SITZ_NAME[s]})`}</title>
            {bildKreis(`koffer-${person.id}`, person.name, person.bild, p.x, p.y, KOFFER_R)}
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
