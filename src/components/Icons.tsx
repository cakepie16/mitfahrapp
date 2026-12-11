// Einfache Icons mit dicken Linien und runden Enden
import type { SVGProps } from 'react';

type P = SVGProps<SVGSVGElement>;
const basis = (p: P) => ({
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2.4,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
  ...p,
});

export const IconAuto = (p: P) => (
  <svg {...basis(p)}>
    <path d="M4 15.5V13l2-5h12l2 5v2.5" />
    <path d="M3 15.5h18v2H3z" />
    <circle cx="7.5" cy="18" r="1.6" />
    <circle cx="16.5" cy="18" r="1.6" />
  </svg>
);
export const IconListe = (p: P) => (
  <svg {...basis(p)}>
    <path d="M8 6h12M8 12h12M8 18h12" />
    <circle cx="4" cy="6" r="0.8" />
    <circle cx="4" cy="12" r="0.8" />
    <circle cx="4" cy="18" r="0.8" />
  </svg>
);
export const IconStatistik = (p: P) => (
  <svg {...basis(p)}>
    <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
  </svg>
);
export const IconPerson = (p: P) => (
  <svg {...basis(p)}>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21c1-4 4-6 8-6s7 2 8 6" />
  </svg>
);
export const IconLeute = (p: P) => (
  <svg {...basis(p)}>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20c.8-3.5 3.3-5.5 6.5-5.5s5.7 2 6.5 5.5" />
    <path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c2 .7 3.2 2.4 3.6 5.2" />
  </svg>
);
export const IconZahnrad = (p: P) => (
  <svg {...basis(p)}>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" />
  </svg>
);
export const IconGlocke = (p: P) => (
  <svg {...basis(p)}>
    <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" />
    <path d="M10 21h4" />
  </svg>
);
export const IconLautsprecher = ({ aus, ...p }: P & { aus?: boolean }) => (
  <svg {...basis(p)}>
    <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
    {aus ? <path d="m16 9.5 5 5M21 9.5l-5 5" /> : <path d="M16 9a4.5 4.5 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" />}
  </svg>
);
export const IconHaken = (p: P) => (
  <svg {...basis(p)}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </svg>
);
export const IconKreuz = (p: P) => (
  <svg {...basis(p)}>
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);
export const IconPlus = (p: P) => (
  <svg {...basis(p)}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);
export const IconUhr = (p: P) => (
  <svg {...basis(p)}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </svg>
);
export const IconSchule = (p: P) => (
  <svg {...basis(p)}>
    <path d="M3 10 12 5l9 5-9 5z" />
    <path d="M7 12.5V17c3 2 7 2 10 0v-4.5" />
  </svg>
);
export const IconHaus = (p: P) => (
  <svg {...basis(p)}>
    <path d="M4 11 12 4l8 7" />
    <path d="M6 10v10h12V10" />
  </svg>
);
export const IconPfeil = (p: P) => (
  <svg {...basis(p)}>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);
export const IconZurueck = (p: P) => (
  <svg {...basis(p)}>
    <path d="M19 12H5M11 6l-6 6 6 6" />
  </svg>
);
export const IconDownload = (p: P) => (
  <svg {...basis(p)}>
    <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
  </svg>
);
export const IconStern = ({ voll, halb, ...p }: P & { voll?: boolean; halb?: boolean }) => (
  <svg viewBox="0 0 24 24" aria-hidden {...p}>
    <defs>
      <linearGradient id="stern-halb">
        <stop offset="50%" stopColor="#111" />
        <stop offset="50%" stopColor="#fff" />
      </linearGradient>
    </defs>
    <path
      d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z"
      fill={voll ? '#111' : halb ? 'url(#stern-halb)' : '#fff'}
      stroke="#111"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
  </svg>
);
