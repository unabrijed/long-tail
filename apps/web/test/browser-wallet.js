import { fixture } from '../unit/wallet-fixture.js';

// Test-only Wallet Standard adapter. The signing key lives in this process.
// Only a synthetic transaction with a dummy blockhash may be signed.
export async function installWallet(page) {
  const f = await fixture();
  await page.exposeFunction('signTestMessage', (message) => {
    if (!Buffer.from(message).toString().includes('This message cannot authorize a transaction.'))
      throw Error('Unexpected message');
    return Array.from(f.signature(Buffer.from(message)));
  });
  await page.exposeFunction('signTestSwap', (wire) => {
    if (!f.state.requests.includes('simulateTransaction')) throw Error('No test simulation');
    return Array.from(f.signTransaction(wire));
  });
  await page.addInitScript((address) => {
    const account = {
      address,
      chains: ['solana:mainnet'],
      features: ['solana:signMessage', 'solana:signTransaction'],
    };
    const accounts = [account];
    const provider = {
      name: 'Test wallet',
      accounts,
      chains: account.chains,
      features: {
        'standard:connect': { connect: async () => ({ accounts }) },
        'standard:disconnect': { disconnect: async () => {} },
        'standard:events': { on: () => () => {} },
        'solana:signMessage': {
          signMessage: async ({ message }) => [
            {
              signedMessage: message,
              signature: Uint8Array.from(await window.signTestMessage(Array.from(message))),
            },
          ],
        },
        'solana:signTransaction': {
          signTransaction: async ({ transaction }) => {
            if (!window.confirm('Allow this test swap?')) throw Error('Cancelled');
            return [
              { signedTransaction: Uint8Array.from(await window.signTestSwap(Array.from(transaction))) },
            ];
          },
        },
      },
    };
    const register = (api) => api.register(provider);
    window.addEventListener('wallet-standard:app-ready', ({ detail }) => register(detail));
    window.dispatchEvent(new CustomEvent('wallet-standard:register-wallet', { detail: register }));
  }, f.owner);
  return f;
}
