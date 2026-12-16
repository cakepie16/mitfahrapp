// Das silberne Auto: von der Seite (Startbildschirm) und von oben (Sitzplan). Schlicht, leicht comicartig, ohne Gesicht.

/** Mischt eine Farbe (#rrggbb) mit Weiß (t > 0) oder Schwarz (t < 0). */
function mische(hex: string, t: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ziel = t > 0 ? 255 : 0;
  const k = Math.abs(t);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((x) => Math.round(x + (ziel - x) * k));
  return `#${c.map((x) => x.toString(16).padStart(2, '0')).join('')}`;
}

export const gueltigeFarbe = (f: string | null | undefined): f is string => !!f && /^#[0-9a-fA-F]{6}$/.test(f);

/** Lack des Autos: ohne Farbe silbergrau (wie bisher), sonst ein Verlauf aus der gewählten Farbe. */
export function SilberVerlauf({ id, farbe }: { id: string; farbe?: string | null }) {
  const stops = gueltigeFarbe(farbe)
    ? [mische(farbe, 0.45), mische(farbe, 0.15), farbe, mische(farbe, -0.18)]
    : ['#f6f6f7', '#e8e8ea', '#cfd0d3', '#b8babe'];
  return (
    <linearGradient id={id} x1="0" y1="0" x2="0.35" y2="1">
      <stop offset="0" stopColor={stops[0]} />
      <stop offset="0.45" stopColor={stops[1]} />
      <stop offset="0.75" stopColor={stops[2]} />
      <stop offset="1" stopColor={stops[3]} />
    </linearGradient>
  );
}

export function AutoSeite({ className, raederDrehen = true, farbe }: { className?: string; raederDrehen?: boolean; farbe?: string | null }) {
  const verlauf = `auto-seite-${gueltigeFarbe(farbe) ? farbe.slice(1) : 'silber'}`;
  const rad = (x: number) => (
    <g>
      <circle cx={x} cy="86" r="17" fill="#111" />
      <g className={raederDrehen ? 'rad' : undefined}>
        <circle cx={x} cy="86" r="8" fill="#d2d3d6" stroke="#111" strokeWidth="3" />
        <path d={`M${x - 6} ${86}h12M${x} ${80}v12`} stroke="#111" strokeWidth="2.5" strokeLinecap="round" />
      </g>
    </g>
  );
  return (
    <svg className={className} viewBox="0 0 220 110" role="img" aria-label="Silbernes Auto">
      <defs>
        <SilberVerlauf id={verlauf} farbe={farbe} />
      </defs>
      {/* Karosserie */}
      <path
        d="M14 80c-4 0-6-3-6-7v-9c0-6 4-10 10-11l26-4 26-22c5-4 10-6 17-6h46c8 0 13 3 18 8l18 20 22 4c7 1 11 6 11 12v8c0 4-3 7-7 7z"
        fill={`url(#${verlauf})`}
        stroke="#111"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      {/* Fenster */}
      <path d="M56 48l20-18c4-3 7-4 12-4h18v22z" fill="#fff" stroke="#111" strokeWidth="3.5" strokeLinejoin="round" />
      <path d="M114 26h21c6 0 9 2 13 6l15 16h-49z" fill="#fff" stroke="#111" strokeWidth="3.5" strokeLinejoin="round" />
      {/* Türlinie und Griff */}
      <path d="M110 50v28" stroke="#111" strokeWidth="3" strokeLinecap="round" />
      <path d="M92 58h10M124 58h10" stroke="#111" strokeWidth="3" strokeLinecap="round" />
      {/* Licht vorne (rot nur als Akzent hinten) */}
      <path d="M200 60h8" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
      <path d="M12 62h6" stroke="#D62828" strokeWidth="5" strokeLinecap="round" />
      {/* Glanz */}
      <path d="M64 56h30" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity="0.8" />
      {rad(52)}
      {rad(170)}
    </svg>
  );
}

/** Um so viel ist das Auto mit dritter Sitzreihe länger. */
export const DRITTE_REIHE_PLUS = 84;

/** Auto von oben (Front zeigt nach oben). Sitzkoordinaten für den Sitzplan. */
export const SITZ_POS = {
  fahrer: { x: 68, y: 150 },
  beifahrer: { x: 132, y: 150 },
  hinten_links: { x: 56, y: 242 },
  hinten_mitte: { x: 100, y: 242 },
  hinten_rechts: { x: 144, y: 242 },
  dritte_links: { x: 72, y: 326 },
  dritte_rechts: { x: 128, y: 326 },
} as const;

export function AutoOben({ verlaufId, farbe, lang = false }: { verlaufId: string; farbe?: string | null; lang?: boolean }) {
  const d = lang ? DRITTE_REIHE_PLUS : 0;
  return (
    <g>
      <defs>
        <SilberVerlauf id={verlaufId} farbe={farbe} />
      </defs>
      {/* Räder */}
      {[
        [14, 78],
        [174, 78],
        [14, 252 + d],
        [174, 252 + d],
      ].map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width="12" height="34" rx="5" fill="#111" />
      ))}
      {/* Spiegel */}
      <path d="M22 118l-12-4v12z" fill="#b8babe" stroke="#111" strokeWidth="3" strokeLinejoin="round" />
      <path d="M178 118l12-4v12z" fill="#b8babe" stroke="#111" strokeWidth="3" strokeLinejoin="round" />
      {/* Karosserie */}
      <path
        d={`M100 14c38 0 70 8 74 40l4 40v${186 + d}c0 24-14 40-38 40H60c-24 0-38-16-38-40V94l4-40c4-32 36-40 74-40z`}
        fill={`url(#${verlaufId})`}
        stroke="#111"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      {/* Motorhaube */}
      <path d="M58 30c10 8 74 8 84 0" fill="none" stroke="#111" strokeWidth="2.5" strokeLinecap="round" opacity="0.35" />
      {/* Frontscheibe */}
      <path d="M44 100c8-14 104-14 112 0l-8 14c-28-8-68-8-96 0z" fill="#fff" stroke="#111" strokeWidth="3" strokeLinejoin="round" />
      {/* Heckscheibe */}
      <path d={`M52 ${296 + d}c28 8 68 8 96 0l6 14c-24 10-84 10-108 0z`} fill="#fff" stroke="#111" strokeWidth="3" strokeLinejoin="round" />
      {/* Lichter */}
      <path d="M48 26h14M138 26h14" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
      <path d={`M44 ${316 + d}h16M140 ${316 + d}h16`} stroke="#D62828" strokeWidth="5" strokeLinecap="round" />
    </g>
  );
}
