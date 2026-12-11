import type { Metadata, Viewport } from 'next';
import { Rubik } from 'next/font/google';
import 'leaflet/dist/leaflet.css';
import './globals.css';
import { AppProvider } from '@/components/AppContext';
import { Shell } from '@/components/Shell';
import { SwRegistrierung } from '@/components/SwRegistrierung';

const rubik = Rubik({ subsets: ['latin', 'latin-ext'], weight: ['400', '500', '600', '700'], variable: '--font-rubik', display: 'swap' });
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || '';

// Content-Security-Policy: Die Seite darf nur mit diesen Diensten sprechen und keine fremden
// Skripte nachladen. (GitHub Pages kann keine HTTP-Header setzen – deshalb als <meta>.)
const supabase = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/$/, '');
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: https://tile.openstreetmap.org ${supabase}`,
  "font-src 'self' data:",
  `connect-src 'self' ${supabase} ${supabase.replace(/^https:/, 'wss:')} https://router.project-osrm.org https://photon.komoot.io`,
  "worker-src 'self'",
  "manifest-src 'self'",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  'upgrade-insecure-requests',
].join('; ');

export const metadata: Metadata = {
  title: 'Mitfahren',
  description: 'Mitfahrgelegenheiten auf der Heimfahrt von der Schule',
  applicationName: 'Mitfahren',
  appleWebApp: { capable: true, title: 'Mitfahren', statusBarStyle: 'default' },
  icons: {
    icon: [{ url: `${basePath}/icon-192.png`, sizes: '192x192', type: 'image/png' }],
    apple: [{ url: `${basePath}/apple-touch-icon.png`, sizes: '180x180' }],
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: '#e8e8ea',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="de" className={rubik.variable}>
      <head>
        {process.env.NODE_ENV === 'production' && <meta httpEquiv="Content-Security-Policy" content={csp} />}
        <meta name="referrer" content="strict-origin-when-cross-origin" />
      </head>
      <body>
        <AppProvider>
          <Shell>{children}</Shell>
        </AppProvider>
        <SwRegistrierung />
      </body>
    </html>
  );
}
