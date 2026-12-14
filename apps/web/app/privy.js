'use client';
import { useEffect, useMemo, useRef } from 'react';
import { mainnet } from './solana-rpc';
import { PrivyProvider, useLogin, useModalStatus, usePrivy } from '@privy-io/react-auth';
import {
  useWallets,
  useSignMessage,
  useSignTransaction,
  useCreateWallet,
  toSolanaWalletConnectors,
} from '@privy-io/react-auth/solana';

const config = {
  // Use the login methods the app owner has enabled in the Privy dashboard.
  appearance: { theme: 'light', accentColor: '#076B50', walletChainType: 'solana-only' },
  externalWallets: { solana: { connectors: toSolanaWalletConnectors({ shouldAutoConnect: false }) } },
  embeddedWallets: {
    ethereum: { createOnLogin: 'off' },
    solana: { createOnLogin: 'all-users' },
    showWalletUIs: true,
  },
};
const options = { uiOptions: { showWalletUIs: true } };

function Embedded({ accept, cancel, onModal, method, onMissing }) {
  const { ready, authenticated, logout } = usePrivy();
  const { isOpen } = useModalStatus();
  const { wallets, ready: walletsReady } = useWallets();
  const { signMessage } = useSignMessage();
  const { signTransaction } = useSignTransaction();
  const { createWallet } = useCreateWallet();
  const { login } = useLogin({ onError: () => cancel('Privy sign-in was cancelled or unavailable.') });
  const attempted = useRef(false);
  const embedded = wallets.find((w) => w.standardWallet?.isPrivyWallet);
  const bridge = useRef(null);
  useEffect(() => {
    bridge.current = { embedded, logout, signMessage, signTransaction, authenticated, createWallet };
  }, [embedded, logout, signMessage, signTransaction, authenticated, createWallet]);
  useEffect(() => {
    onModal(isOpen);
    return () => onModal(false);
  }, [isOpen, onModal]);
  useEffect(() => {
    if (!ready || authenticated || attempted.current) return;
    attempted.current = true;
    login(method === 'email' ? { loginMethods: ['email'] } : undefined);
  }, [ready, authenticated, login, method]);
  const address = embedded?.address;
  // An existing Privy session can have been created before wallet onboarding was enabled.
  useEffect(() => {
    if (!ready || !authenticated || !walletsReady || isOpen || address) return;
    const timer = setTimeout(() => onMissing(() => () => bridge.current.createWallet()), 1500);
    return () => {
      clearTimeout(timer);
      onMissing(null);
    };
  }, [ready, authenticated, walletsReady, isOpen, address, onMissing]);
  useEffect(() => {
    if (!ready || !authenticated || !walletsReady || !address) {
      accept(null);
      return;
    }
    const get = () => {
      const current = bridge.current;
      if (!current?.authenticated || current.embedded?.address !== address)
        throw Error('The active Privy wallet changed.');
      return current;
    };
    accept({
      name: 'Privy',
      address,
      disconnect: () => bridge.current?.logout(),
      async signMessage(message) {
        const session = get();
        const result = await session.signMessage({ wallet: session.embedded, message, options });
        get();
        return result.signature;
      },
      async signTransaction(transaction) {
        const session = get();
        const result = await session.signTransaction({
          wallet: session.embedded,
          transaction,
          chain: 'solana:mainnet',
          options,
        });
        get();
        return result.signedTransaction;
      },
    });
    return () => accept(null);
  }, [address, ready, walletsReady, authenticated, accept]);
  useEffect(() => {
    if (isOpen || address) return;
    const timeout = setTimeout(
      () => cancel('Privy did not return a Solana wallet. Try again or use a connected wallet.'),
      45000,
    );
    return () => clearTimeout(timeout);
  }, [isOpen, address, cancel]);
  return null;
}

export default function PrivyBridge({ appId, ...rest }) {
  const settings = useMemo(
    () => ({ ...config, solana: { rpcs: { 'solana:mainnet': mainnet(appId) } } }),
    [appId],
  );
  return (
    <PrivyProvider appId={appId} config={settings}>
      <Embedded {...rest} />
    </PrivyProvider>
  );
}
