'use client';
import { Component, createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { getWallets } from '@wallet-standard/app';
import { Wallet, Unplug, ArrowUpRight } from 'lucide-react';
import { Loading } from './loaders';

const Bridge = dynamic(() => import('./privy'), { ssr: false });
const Connection = createContext(null);
export const useWallet = () => useContext(Connection);
const label = (key) => key.slice(0, 5) + '…' + key.slice(-5);

class ProviderBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.fail('Privy did not load. Check the app configuration or use a Solana wallet.');
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function WalletProvider({ appId, epoch, children }) {
  const [wallet, setWallet] = useState(null);
  const [privy, setPrivy] = useState(false);
  const [createWallet, setCreateWallet] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [error, setError] = useState('');
  const current = useRef(null);
  const pending = useRef(0);
  const accept = useCallback((next) => {
    current.current = next;
    setWallet(next);
    if (next) setError('');
  }, []);
  const cancel = useCallback(
    (message) => {
      pending.current++;
      setPrivy(false);
      setCreateWallet(null);
      setModalOpen(false);
      accept(null);
      setError(message);
    },
    [accept],
  );
  const disconnect = useCallback(async () => {
    const previous = current.current;
    cancel('');
    try {
      await previous?.disconnect?.();
    } catch {
      setError('Disconnected from Bonsai. Check your wallet connection settings.');
    }
  }, [cancel]);
  const previousEpoch = useRef(epoch);
  useEffect(() => {
    if (previousEpoch.current !== epoch) {
      previousEpoch.current = epoch;
      disconnect();
    }
  }, [epoch, disconnect]);
  useEffect(() => {
    if (!wallet?.watch) return;
    return wallet.watch(() => cancel('The wallet account changed. Connect again.'));
  }, [wallet, cancel]);
  useEffect(() => {
    if (!appId) return;
    const params = new URLSearchParams(location.search);
    if (params.has('privy_oauth_code') || params.has('privy_oauth_state')) setPrivy(true);
  }, [appId]);
  const connect = async (provider) => {
    const attempt = ++pending.current;
    setError('');
    try {
      const { accounts } = await provider.features['standard:connect'].connect();
      const account = accounts.find(
        (a) => a.chains.includes('solana:mainnet') && a.features.includes('solana:signMessage'),
      );
      if (!account) throw Error('Use an account with Solana message signing.');
      const { address } = account;
      const features = provider.features;
      const active = () =>
        current.current?.address === address && provider.accounts.some((a) => a.address === address);
      if (attempt !== pending.current) return;
      accept({
        name: provider.name,
        address,
        active,
        disconnect: () => features['standard:disconnect']?.disconnect(),
        watch: (onChange) =>
          features['standard:events']?.on('change', ({ accounts }) => {
            if (accounts && accounts[0]?.address !== address) onChange();
          }),
        async signMessage(message) {
          if (!active()) throw Error('Reconnect your wallet.');
          const [output] = await features['solana:signMessage'].signMessage({ account, message });
          if (!active() || output.signedMessage?.toString() !== message.toString())
            throw Error('Wallet message changed. Try again.');
          return output.signature;
        },
        signTransaction:
          features['solana:signTransaction'] && account.features.includes('solana:signTransaction')
            ? async (transaction) => {
                if (!active()) throw Error('Reconnect your wallet.');
                const [output] = await features['solana:signTransaction'].signTransaction({
                  account,
                  transaction,
                  chain: 'solana:mainnet',
                });
                if (!active()) throw Error('Wallet changed. Start again.');
                return output.signedTransaction;
              }
            : null,
      });
    } catch {
      if (attempt === pending.current)
        cancel('Connection cancelled or unsupported. Choose a Solana wallet that supports message signing.');
    }
  };
  const startPrivy = (method) => {
    pending.current++;
    setError('');
    setPrivy(method === 'email' ? 'email' : true);
  };
  return (
    <Connection.Provider
      value={{
        wallet,
        privy,
        modalOpen,
        error,
        appId,
        connect,
        disconnect,
        startPrivy,
        createWallet:
          createWallet &&
          (async () => {
            try {
              await createWallet();
            } catch {
              cancel('Solana wallet creation was cancelled or unavailable. Please try again.');
            }
          }),
        active: (peer) => current.current === peer,
      }}
    >
      {children}
      {privy && appId && (
        <ProviderBoundary fail={cancel}>
          <Bridge
            appId={appId}
            accept={accept}
            cancel={cancel}
            onModal={setModalOpen}
            method={privy}
            onMissing={setCreateWallet}
          />
        </ProviderBoundary>
      )}
    </Connection.Provider>
  );
}

export function WalletChoice({ disabled = false }) {
  const { wallet, privy, error, appId, connect, disconnect, startPrivy, createWallet } = useWallet();
  const [providers, setProviders] = useState([]);
  const [connecting, setConnecting] = useState(false);
  useEffect(() => {
    const registry = getWallets();
    const refresh = () =>
      setProviders(
        registry
          .get()
          .filter(
            (p) =>
              p.chains.includes('solana:mainnet') &&
              p.features['standard:connect'] &&
              p.features['solana:signMessage'] &&
              !p.isPrivyWallet,
          ),
      );
    refresh();
    const off = [registry.on('register', refresh), registry.on('unregister', refresh)];
    return () => off.forEach((unsubscribe) => unsubscribe());
  }, []);
  return (
    <div className="walletPicker">
      {wallet ? (
        <div className="row">
          <span title={wallet.address}>
            <Wallet />
            {wallet.name} · {label(wallet.address)}
          </span>
          <button type="button" disabled={disabled} aria-label="Disconnect wallet" onClick={disconnect}>
            <Unplug /> Disconnect
          </button>
        </div>
      ) : privy || connecting ? (
        <div className="row">
          {createWallet ? (
            <button type="button" className="outline" disabled={disabled} onClick={createWallet}>
              <Wallet /> Create Solana wallet
            </button>
          ) : (
            <Loading>Connecting wallet</Loading>
          )}
          <button type="button" onClick={disconnect}>
            Cancel
          </button>
        </div>
      ) : (
        <>
          {appId && (
            <button type="button" className="outline" disabled={disabled} onClick={startPrivy}>
              <Wallet />
              Create or use a Privy wallet
            </button>
          )}
          {providers.map((p, i) => (
            <button
              type="button"
              className="outline"
              key={i}
              disabled={disabled}
              onClick={async () => {
                setConnecting(true);
                try {
                  await connect(p);
                } finally {
                  setConnecting(false);
                }
              }}
            >
              <Wallet />
              Connect {p.name}
            </button>
          ))}
          {!providers.length && !appId && (
            <div className="walletHelp">
              <span>Open this page in a Solana wallet browser or install a compatible wallet.</span>
              <a href="https://phantom.com/download" target="_blank" rel="noreferrer">
                Get Phantom <ArrowUpRight />
              </a>
            </div>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

// Account authentication signs only an expiring, site-bound plain-text message.
// This helper has no transaction or swap execution capability.
export async function proveWallet(api, wallet, action, { handle, current } = {}) {
  if (!wallet) throw Error('Connect your wallet first.');
  const { nonce, message } = await api('/v1/wallet/challenge', 'POST', {
    address: wallet.address,
    action,
    handle,
  });
  if (
    !message.startsWith(
      location.host + ' wants you to sign in with your Solana account:\n' + wallet.address + '\n\n',
    ) ||
    !message.includes('\nURI: ' + location.origin + '\n') ||
    !message.includes('\nNonce: ' + nonce + '\n')
  )
    throw Error('This sign-in request belongs to a different site.');
  let signature;
  try {
    signature = await wallet.signMessage(new TextEncoder().encode(message));
  } catch {
    throw Error('Signature cancelled or unavailable. Please try again.');
  }
  if (signature?.length !== 64) throw Error('Invalid wallet signature.');
  return api('/v1/wallet/verify', 'POST', {
    nonce,
    signature: btoa(String.fromCharCode(...signature)),
    current,
  });
}
