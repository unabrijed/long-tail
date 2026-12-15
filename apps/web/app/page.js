import { BookOpen, CirclePlay, Terminal } from 'lucide-react';
import { introduction } from './guide/content';
import { guide, pageMetadata, preview, studio } from './site';
import { StructuredData } from './structured-data';
import Studio from './studio';

const bing = process.env.BING_SITE_VERIFICATION?.trim();
export const metadata = {
  ...pageMetadata(studio),
  verification: preview
    ? undefined
    : {
        google: process.env.GOOGLE_SITE_VERIFICATION?.trim() || undefined,
        other: bing ? { 'msvalidate.01': bing } : undefined,
      },
};

export default function Page() {
  return (
    <>
      <StructuredData page={studio} />
      <Studio>
        <div className="studioIntro">
          <h1>Solana strategy studio</h1>
          <p>Backtest trading rules on up to 30 days of CoinGecko pool data.</p>
          <a className="tryDemo" href="#demo">
            <CirclePlay /> Guided demo
          </a>
          <a className="tryAgent" href="#agent" title="Try the agent">
            <Terminal /> Try the agent
          </a>
          <a href={guide.path} target="_blank" rel="noopener" title="Open the backtesting guide in a new tab">
            <BookOpen /> Backtesting guide
          </a>
        </div>
        <noscript>
          <p>{introduction}</p>
          <p>
            Enable JavaScript to run a simulation. Both the backtesting guide and the MCP setup guide work
            without JavaScript.
          </p>
        </noscript>
      </Studio>
    </>
  );
}
