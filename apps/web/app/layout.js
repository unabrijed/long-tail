import '@fontsource-variable/inter';
import './style.css';
import { Analytics } from '@vercel/analytics/next';
import { site, themeColor } from './site';

export const metadata = {
  metadataBase: site,
  applicationName: 'Bonsai',
  appleWebApp: { title: 'Bonsai', capable: true },
  icons: {
    icon: [
      { url: '/favicon.ico', type: 'image/x-icon', sizes: '16x16 32x32 48x48' },
      { url: '/icon-192.png', type: 'image/png', sizes: '192x192' },
    ],
    apple: { url: '/apple-touch-icon.png', type: 'image/png', sizes: '180x180' },
  },
};

export const viewport = { themeColor, colorScheme: 'light' };

export default function Layout({ children }) {
  return (
    <html lang="en">
      <head>
        <link rel="describedby" type="text/markdown" href="/llms.txt" />
      </head>
      <body>
        {children}
        {process.env.VERCEL === '1' && <Analytics />}
      </body>
    </html>
  );
}
