import type { Metadata, Viewport } from 'next';
import { Rubik } from 'next/font/google';
import 'leaflet/dist/leaflet.css';
import './globals.css';
import { AppProvider } from '@/components/AppContext';
import { Shell } from '@/components/Shell';
import { SwRegistrierung } from '@/components/SwRegistrierung';

const rubik = Rubik({ subsets: ['latin', 'latin-ext'], weight: ['400', '500', '600', '700'], variable: '--font-rubik', display: 'swap' });
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || '';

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
      <body>
        <AppProvider>
          <Shell>{children}</Shell>
        </AppProvider>
        <SwRegistrierung />
      </body>
    </html>
  );
}
