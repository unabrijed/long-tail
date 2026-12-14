import { defaultSolanaRpcsPlugin } from '@privy-io/react-auth/solana';

// The same Solana mainnet RPC powers Privy's transaction preview, the local
// simulation, and the final, user-approved broadcast from the browser.
export function mainnet(appId) {
  return defaultSolanaRpcsPlugin().getDefaultRpcs({ appId })['solana:mainnet'];
}
