'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ZEITRAUM_NAMEN, rasterLabel, zeitraumLaden, zeitraumSpeichern, type Raster, type Zeitraum, type ZeitraumArt } from '@/lib/zeitraum';
import { dosen, euro } from '@/lib/logic';

// ---------- Zeitraum-Auswahl (merkt sich die letzte Auswahl) ----------

export function useZeitraum() {
  const [z, setZ] = useState<Zeitraum>({ art: 'monat' });
  useEffect(() => setZ(zeitraumLaden()), []);
  const setzen = (neu: Zeitraum) => {
    setZ(neu);
    zeitraumSpeichern(neu);
  };
  return [z, setzen] as const;
}

export function ZeitraumAuswahl({ wert, aendern }: { wert: Zeitraum; aendern: (z: Zeitraum) => void }) {
  return (
    <div className="reihe" style={{ gap: 8 }}>
      <select aria-label="Zeitraum" value={wert.art} onChange={(e) => aendern({ ...wert, art: e.target.value as ZeitraumArt })} style={{ width: 'auto', minWidth: 200 }}>
        {(Object.keys(ZEITRAUM_NAMEN) as ZeitraumArt[]).map((a) => (
          <option key={a} value={a}>
            {ZEITRAUM_NAMEN[a]}
          </option>
        ))}
      </select>
      {wert.art === 'eigener' && (
        <>
          <input type="date" aria-label="von" value={wert.von ?? ''} onChange={(e) => aendern({ ...wert, von: e.target.value })} style={{ width: 'auto' }} />
          <span>bis</span>
          <input type="date" aria-label="bis" value={wert.bis ?? ''} onChange={(e) => aendern({ ...wert, bis: e.target.value })} style={{ width: 'auto' }} />
        </>
      )}
    </div>
  );
}

// ---------- Energy-Drink-Dosen (einzige Stelle mit bunten Farben) ----------

const EDITIONS = ['#1f5fbf', '#f2a600', '#d62828', '#00a07a', '#7b4fd6', '#ee7fac', '#f47230', '#2a9fd8'];

function Dose({ farbe, band, halb, schlicht }: { farbe: string; band: string; halb: boolean; schlicht: boolean }) {
  const id = useRef(`d${Math.random().toString(36).slice(2, 8)}`).current;
  return (
    <svg viewBox="0 0 22 40" aria-hidden>
      <defs>
        <clipPath id={id}>
          <rect x="2" y={halb ? 21 : 4} width="18" height={halb ? 15 : 32} rx="2" />
        </clipPath>
      </defs>
      {/* leere Dose als Umriss, gefüllter Teil darüber */}
      <rect x="2" y="4" width="18" height="32" rx="3" fill="#fff" stroke="#111" strokeWidth="1.6" strokeDasharray={halb ? '0' : undefined} />
      <g clipPath={`url(#${id})`}>
        <rect x="2" y="4" width="18" height="32" fill={farbe} />
        {schlicht ? <rect x="2" y="15" width="18" height="8" fill={band} /> : <path d="M2 22 L20 12 L20 18 L2 28z" fill={band} />}
      </g>
      <rect x="2" y="4" width="18" height="32" rx="3" fill="none" stroke="#111" strokeWidth="1.6" />
      <rect x="4" y="1.5" width="14" height="3" rx="1.5" fill="#b8babe" stroke="#111" strokeWidth="1.2" />
    </svg>
  );
}

function DosenReihe({ anzahl, art }: { anzahl: number; art: 'clever' | 'redbull' }) {
  const ganze = Math.floor(anzahl);
  const halb = anzahl - ganze >= 0.5;
  const zeigen = Math.min(ganze, 40);
  return (
    <div className="dosen" aria-hidden>
      {Array.from({ length: zeigen }, (_, i) =>
        art === 'clever' ? <Dose key={i} farbe="#e8e8ea" band="#111" halb={false} schlicht /> : <Dose key={i} farbe={EDITIONS[i % EDITIONS.length]} band="#c0c2c6" halb={false} schlicht={false} />,
      )}
      {halb &&
        (art === 'clever' ? <Dose farbe="#e8e8ea" band="#111" halb schlicht /> : <Dose farbe={EDITIONS[zeigen % EDITIONS.length]} band="#c0c2c6" halb schlicht={false} />)}
      {ganze > zeigen && <span className="klein leise">+{ganze - zeigen}</span>}
    </div>
  );
}

const zahl = (x: number) => x.toLocaleString('de-AT', { maximumFractionDigits: 1 });

export function DosenRechnung({
  eur,
  e,
  wer,
  zeitraumText,
  ca,
}: {
  eur: number;
  e: { preis_clever_eur: number; preis_red_bull_eur: number; pfand_eur: number };
  wer: string;
  zeitraumText: string;
  ca: boolean;
}) {
  const clever = dosen(eur, e.preis_clever_eur, e.pfand_eur);
  const redbull = dosen(eur, e.preis_red_bull_eur, e.pfand_eur);
  return (
    <div className="karte weiss stapel" style={{ gap: 10 }}>
      <h3 style={{ margin: 0 }}>Kosten in Energy-Drinks</h3>
      <p style={{ margin: 0 }}>
        {wer} {zeitraumText}: <strong>{euro(eur, ca)}</strong> = {zahl(clever)} Clever Energy = {zahl(redbull)} Red Bull Edition
      </p>
      {eur <= 0 ? (
        <p className="klein leise" style={{ margin: 0 }}>Noch keine Dose verdient – kostet ja auch nix!</p>
      ) : (
        <>
          <div>
            <div className="klein leise">Clever Energy ({euro(e.preis_clever_eur + e.pfand_eur)} inkl. Pfand)</div>
            <DosenReihe anzahl={clever} art="clever" />
          </div>
          <div>
            <div className="klein leise">Red Bull Edition ({euro(e.preis_red_bull_eur + e.pfand_eur)} inkl. Pfand)</div>
            <DosenReihe anzahl={redbull} art="redbull" />
          </div>
        </>
      )}
    </div>
  );
}

// ---------- Liniendiagramm: eine Linie pro Person ----------

/** Feste Reihenfolge (validiert auf Farbenblind-Tauglichkeit); Farbe hängt an der Person, nicht am Rang. */
export const SERIEN_FARBEN = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
export const MAX_LINIEN = SERIEN_FARBEN.length;

export function LinienDiagramm({
  felder,
  reihen,
  farbe,
  r,
  einheit,
}: {
  felder: string[];
  reihen: { id: string; name: string; werte: number[] }[];
  farbe: (id: string) => string;
  r: Raster;
  einheit: (x: number) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [B, setB] = useState(640);
  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver((e) => setB(Math.max(280, Math.round(e[0].contentRect.width))));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  const H = B < 500 ? 220 : 260;
  const rand = { l: 44, r: 12, o: 14, u: 30 };
  const max = useMemo(() => {
    const m = Math.max(0, ...reihen.flatMap((x) => x.werte));
    if (m <= 0) return 1;
    const stufe = 10 ** Math.floor(Math.log10(m));
    return Math.ceil(m / stufe) * stufe;
  }, [reihen]);
  const x = (i: number) => rand.l + (felder.length <= 1 ? (B - rand.l - rand.r) / 2 : (i * (B - rand.l - rand.r)) / (felder.length - 1));
  const y = (v: number) => H - rand.u - (v / max) * (H - rand.o - rand.u);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const labelJede = Math.max(1, Math.ceil(felder.length / Math.max(3, Math.floor(B / 70))));

  const bewegen = (e: React.PointerEvent) => {
    const rect = (e.currentTarget as SVGElement).getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * B;
    let best = 0;
    for (let i = 0; i < felder.length; i++) if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i;
    setHover(best);
  };

  if (!reihen.length) return <p className="leise klein">Keine Personen ausgewählt.</p>;

  return (
    <div ref={box} style={{ position: 'relative' }}>
      <svg viewBox={`0 0 ${B} ${H}`} style={{ width: '100%', height: 'auto', display: 'block', touchAction: 'pan-y' }} onPointerMove={bewegen} onPointerLeave={() => setHover(null)} role="img" aria-label="Liniendiagramm">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={rand.l} x2={B - rand.r} y1={y(t)} y2={y(t)} stroke="#e4e5e7" strokeWidth="1" />
            <text x={rand.l - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#5b5d63">
              {t.toLocaleString('de-AT', { maximumFractionDigits: 2 })}
            </text>
          </g>
        ))}
        {felder.map((f, i) =>
          i % labelJede === 0 ? (
            <text key={f} x={x(i)} y={H - 10} textAnchor="middle" fontSize="11" fill="#5b5d63">
              {rasterLabel(f, r)}
            </text>
          ) : null,
        )}
        {hover != null && <line x1={x(hover)} x2={x(hover)} y1={rand.o} y2={H - rand.u} stroke="#111" strokeWidth="1" strokeDasharray="3 3" />}
        {reihen.map((s) => (
          <g key={s.id}>
            <polyline points={s.werte.map((v, i) => `${x(i)},${y(v)}`).join(' ')} fill="none" stroke="#fff" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" />
            <polyline points={s.werte.map((v, i) => `${x(i)},${y(v)}`).join(' ')} fill="none" stroke={farbe(s.id)} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            {hover != null && <circle cx={x(hover)} cy={y(s.werte[hover])} r="4.5" fill={farbe(s.id)} stroke="#fff" strokeWidth="2" />}
          </g>
        ))}
      </svg>
      {hover != null && (
        <div
          className="kachel klein"
          style={{
            position: 'absolute',
            top: 8,
            left: `${(x(hover) / B) * 100}%`,
            transform: `translateX(${x(hover) > B / 2 ? 'calc(-100% - 10px)' : '10px'})`,
            pointerEvents: 'none',
            boxShadow: 'var(--schatten)',
            minWidth: 140,
            padding: '8px 10px',
          }}
        >
          <div className="fett">{rasterLabel(felder[hover], r)}{r === 'woche' ? ' (Woche)' : ''}</div>
          {[...reihen]
            .sort((a, b) => b.werte[hover] - a.werte[hover])
            .map((s) => (
              <div key={s.id} className="reihe-zwischen" style={{ gap: 12, flexWrap: 'nowrap' }}>
                <span className="reihe" style={{ gap: 6, flexWrap: 'nowrap' }}>
                  <span style={{ width: 10, height: 3, background: farbe(s.id), borderRadius: 2 }} />
                  {s.name}
                </span>
                <strong>{einheit(s.werte[hover])}</strong>
              </div>
            ))}
        </div>
      )}
      <div className="reihe klein" style={{ gap: 14, marginTop: 6 }}>
        {reihen.map((s) => (
          <span key={s.id} className="reihe" style={{ gap: 6 }}>
            <span style={{ width: 16, height: 3, background: farbe(s.id), borderRadius: 2 }} />
            {s.name}
          </span>
        ))}
      </div>
    </div>
  );
}

export function Kachel({ zahl: z, was }: { zahl: string | number; was: string }) {
  return (
    <div className="kachel">
      <div className="zahl">{z}</div>
      <div className="was">{was}</div>
    </div>
  );
}
