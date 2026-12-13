import { Activity } from 'lucide-react';

export function Attribution() {
  return (
    <a className="dataCredit" href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
      <Activity aria-hidden="true" /> Data by CoinGecko API
    </a>
  );
}
