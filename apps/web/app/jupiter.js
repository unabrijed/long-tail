import {
  fetchAddressesForLookupTables,
  getBase58Decoder,
  getBase64Encoder,
  getBase64Decoder,
} from '@solana/kit';
import {
  check,
  compileSwap,
  parseAmount,
  SLIPPAGE,
  SOL,
  MAX_COMPUTE,
  SwapError,
  verifyBuild,
  verifyMint,
  verifiedSignature,
} from './swap-transaction.js';

const MAINNET = '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d';
const SYSTEM = '11111111111111111111111111111111';
const commitment = 'confirmed';
const base64 = (data) => getBase64Decoder().decode(data);
const call = (plan, signal) => plan.send({ abortSignal: signal });
const timeout = (signal, ms = 12000) =>
  signal ? AbortSignal.any([signal, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms);
const decodeAddress = (data) => getBase58Decoder().decode(data);

// Resolve and validate balances from the same Solana network used to sign.
// A symbol or the amount shown on a chart can never authorize a transfer.
function balance(record, token, owner) {
  if (!record) return 0n;
  const data = getBase64Encoder().encode(record.data[0]);
  check(
    record.owner === token.program &&
      data.length >= 165 &&
      data[108] === 1 &&
      decodeAddress(data.subarray(0, 32)) === token.mint &&
      decodeAddress(data.subarray(32, 64)) === owner,
    'This token account is frozen or could not be verified.',
  );
  return new DataView(data.buffer, data.byteOffset, data.byteLength).getBigUint64(64, true);
}

function holdings([wallet, source, destination], route) {
  const { owner, input, output } = route;
  check(!wallet || (wallet.owner === SYSTEM && !wallet.executable), 'Use a standard Solana wallet account.');
  const sol = BigInt(wallet?.lamports ?? 0);
  return {
    sol,
    input: input.mint === SOL ? sol : balance(source, input, owner),
    output: output.mint === SOL ? sol : balance(destination, output, owner),
  };
}

async function jupiterBuild({ inputMint, outputMint, amount, taker }, signal) {
  const params = new URLSearchParams({
    inputMint,
    outputMint,
    amount: String(amount),
    taker,
    slippageBps: String(SLIPPAGE),
    wrapAndUnwrapSol: 'true',
  });
  const response = await fetch('https://api.jup.ag/swap/v2/build?' + params, {
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal,
  });
  check(response.status !== 429, 'Jupiter is busy. Wait a few seconds before getting a new quote.');
  check(response.ok, 'Jupiter could not find a route for this amount. Try a different amount or pair.');
  return response.json();
}

async function simulate(rpc, tx, accounts, signal) {
  const { value } = await call(
    rpc.simulateTransaction(base64(tx.wire), {
      commitment,
      encoding: 'base64',
      sigVerify: false,
      accounts: { encoding: 'base64', addresses: accounts },
    }),
    signal,
  );
  check(
    value && !value.err && value.accounts?.length === 3 && Number(value.unitsConsumed) > 0,
    'Solana simulation failed. Check your balances, SOL for fees and the selected tokens.',
  );
  return value;
}

// The exact transaction that will be signed must simulate an exact debit,
// delivery to the wallet and no unexplained SOL transfer.
export function verifySimulation(route, before, after, fee) {
  const start = holdings(before, route),
    end = holdings(after, route);
  const rent = route.output.mint !== SOL && !before[2] ? BigInt(after[2]?.lamports ?? 0) : 0n;
  check(
    fee >= 5000n && fee <= 1005000n && rent >= 0n && rent <= 5000000n,
    'The estimated fees or account deposit exceed the safety limit.',
  );
  const costs = fee + rent;
  const spent = start.input - end.input - (route.input.mint === SOL ? costs : 0n);
  const received = end.output - start.output + (route.output.mint === SOL ? costs : 0n);
  check(
    spent === route.amount &&
      received >= route.minimum &&
      (route.input.mint === SOL || route.output.mint === SOL || start.sol - end.sol === costs),
    'The simulated wallet changes did not match this quote. Nothing was submitted.',
  );
  check((route.input.mint !== SOL || !after[1]) && (route.output.mint !== SOL || !after[2]));
  return { rent, received };
}

async function prepare({ rpc, owner, input, output, text, signal }) {
  const amount = parseAmount(text, input.decimals);
  const started = Date.now();
  const [chain, records, build] = await Promise.all([
    call(rpc.getGenesisHash(), signal),
    call(rpc.getMultipleAccounts([input.mint, output.mint], { commitment, encoding: 'jsonParsed' }), signal),
    jupiterBuild({ inputMint: input.mint, outputMint: output.mint, amount, taker: owner }, signal),
  ]);
  check(chain === MAINNET, 'The wallet network is not Solana mainnet.');
  const [tokenIn, tokenOut] = await Promise.all([
    verifyMint(owner, input, records.value[0]),
    verifyMint(owner, output, records.value[1]),
  ]);
  const route = verifyBuild(build, { owner, input: tokenIn, output: tokenOut, amount });
  const accounts = [owner, tokenIn.ata, tokenOut.ata];
  const [before, block, tables] = await Promise.all([
    call(rpc.getMultipleAccounts(accounts, { commitment, encoding: 'base64' }), signal),
    call(rpc.getLatestBlockhash({ commitment }), signal),
    fetchAddressesForLookupTables(route.tables, rpc, { commitment, abortSignal: signal }),
  ]);
  const holdingsBefore = holdings(before.value, route);
  const trial = compileSwap(route, block.value, tables, MAX_COMPUTE);
  const priceImpact = Number(build.priceImpactPct);
  const quote = {
    amount,
    expected: route.expected,
    minimum: route.minimum,
    venues: route.venues,
    priceImpact: build.priceImpactPct != null && Number.isFinite(priceImpact) ? priceImpact * 100 : null,
    balance: holdingsBefore.input,
    expires: started + 30000,
  };
  if (holdingsBefore.input < amount || holdingsBefore.sol < (input.mint === SOL ? amount : 0n) + 5000n)
    return {
      ...quote,
      warning:
        'Insufficient balance. You need the input tokens and SOL for network fees and account deposits.',
    };
  if ((input.mint === SOL && before.value[1]) || (output.mint === SOL && before.value[2]))
    return {
      ...quote,
      warning: 'An existing wrapped SOL account would be closed. Use another wallet or unwrap separately.',
    };
  const estimate = await simulate(rpc, trial, accounts, signal);
  const units = Math.min(MAX_COMPUTE, Math.ceil(Number(estimate.unitsConsumed) * 1.2) + 1000);
  const tx = compileSwap(route, block.value, tables, units);
  const [simulation, network] = await Promise.all([
    simulate(rpc, tx, accounts, signal),
    call(rpc.getFeeForMessage(base64(tx.message), { commitment }), signal),
  ]);
  check(network.value != null, 'The network estimate expired. Get a new quote.');
  const fee = BigInt(network.value);
  const { rent, received } = verifySimulation(route, before.value, simulation.accounts, fee);
  return { ...quote, fee, rent, received, approve: approval({ rpc, owner, tx, expires: quote.expires }) };
}

export async function quoteSwap(options) {
  try {
    const result = await prepare({ ...options, signal: timeout(options.signal, 23000) });
    check(Date.now() < result.expires, 'The quote expired. Please refresh it.');
    return result;
  } catch (error) {
    if (error instanceof SwapError) throw error;
    throw new SwapError(
      'Could not verify this route with Solana and Jupiter. Check your connection and try again.',
    );
  }
}

function approval({ rpc, owner, tx, expires }) {
  let used = false;
  return async function approve({ wallet, active, verifyAccount, onSubmit }) {
    function current() {
      check(active() && wallet.address === owner, 'Your account changed. Nothing was submitted.');
      check(Date.now() < expires, 'The quote expired. Nothing was submitted.');
    }
    check(!used, 'Request a new quote for each approval.');
    used = true;
    current();
    await verifyAccount();
    current();
    let signed;
    try {
      signed = Uint8Array.from(await wallet.signTransaction(tx.wire.slice()));
    } catch {
      throw new SwapError('Wallet approval cancelled or unavailable. Nothing was submitted.');
    }
    current();
    const signature = await verifiedSignature(tx, signed, owner);
    await verifyAccount();
    current();
    onSubmit(signature);
    // A network timeout is ambiguous after dispatch. Never submit a second time.
    try {
      const sent = await call(
        rpc.sendTransaction(base64(signed), {
          encoding: 'base64',
          preflightCommitment: commitment,
          skipPreflight: false,
          maxRetries: 0n,
        }),
        timeout(null, 15000),
      );
      if (sent !== signature) return { signature, status: 'unknown' };
    } catch {
      return { signature, status: 'unknown' };
    }
    return { signature, status: 'sent' };
  };
}

export async function swapStatus(rpc, signature, signal) {
  const { value } = await call(
    rpc.getSignatureStatuses([signature], { searchTransactionHistory: true }),
    timeout(signal, 6000),
  );
  if (value[0]?.err) return 'failed';
  if (['confirmed', 'finalized'].includes(value[0]?.confirmationStatus)) return 'confirmed';
  return 'pending';
}
