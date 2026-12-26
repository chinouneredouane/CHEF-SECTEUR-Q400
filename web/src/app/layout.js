import './globals.css';
import { AppProvider } from '@/components/AppContext';
import Shell from '@/components/Shell';

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || '';
export const metadata = {
  title: 'Q400 CS · Chef Secteur',
  description: 'Q400 crew roster, flight-time alerts, training, swaps and sector audit',
  manifest: `${BASE}/manifest.webmanifest`,
  icons: { icon: `${BASE}/icons/icon-192.png`, apple: `${BASE}/icons/apple-touch-icon.png` },
  appleWebApp: { capable: true, title: 'Q400 CS' }
};
export const viewport = { themeColor: '#042C6B', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <AppProvider><Shell>{children}</Shell></AppProvider>
      </body>
    </html>
  );
}
