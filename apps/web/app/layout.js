import '@fontsource-variable/inter';
import './style.css';
import './chart.css';
import { Analytics } from '@vercel/analytics/next';

export const metadata = {
  title: 'Bonsai — Strategy studio',
  icons: { icon: '/bonsai.svg' },
  description: 'Build and test Solana paper strategies.',
};

export default function Layout({ children }) {
  return (
    <html lang="en">
      <body>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
