import '@fontsource-variable/inter';
import './style.css';
import { Analytics } from '@vercel/analytics/next';

export const metadata = {
  title: 'Tailsmith — Strategy studio',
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
