'use client';
import { useEffect, useImperativeHandle } from 'react';
import { Captcha, PrivyProvider, useLoginWithEmail, usePrivy } from '@privy-io/react-auth';

// Email authentication is independent of the optional Solana wallet provider.
const config = {
  loginMethods: ['email'],
  externalWallets: { disableAllExternalWallets: true, walletConnect: { enabled: false } },
  embeddedWallets: {
    ethereum: { createOnLogin: 'off' },
    solana: { createOnLogin: 'off' },
  },
};

function EmailCode({ connection, onReady }) {
  const { ready, authenticated, getAccessToken, logout } = usePrivy();
  const { sendCode, loginWithCode } = useLoginWithEmail();
  useEffect(() => {
    onReady(ready);
    return () => onReady(false);
  }, [ready, onReady]);
  useImperativeHandle(connection, () => ({
    async send(email) {
      // Do not silently sign in a previous user of a shared device.
      if (authenticated) await logout();
      await sendCode({ email });
    },
    async verify(code) {
      await loginWithCode({ code });
      return getAccessToken();
    },
    logout,
  }));
  return <Captcha />;
}

export default function EmailProvider({ appId, ...props }) {
  return (
    <PrivyProvider appId={appId} config={config}>
      <EmailCode {...props} />
    </PrivyProvider>
  );
}
