// Pure checks for the Solana transaction presented to a human. This module
// never connects a wallet, prompts for a signature or submits a transaction.
import {
  AccountRole,
  address,
  appendTransactionMessageInstructions,
  assertIsTransactionWithinSizeLimit,
  compileTransaction,
  compressTransactionMessageUsingAddressLookupTables,
  createTransactionMessage,
  getBase58Decoder,
  getBase64Encoder,
  getPublicKeyFromAddress,
  getTransactionEncoder,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  verifySignature,
} from '@solana/kit';
import {
  findAssociatedTokenPda,
  TOKEN_PROGRAM_ADDRESS,
  ASSOCIATED_TOKEN_PROGRAM_ADDRESS,
} from '@solana-program/token';
import { TOKEN_2022_PROGRAM_ADDRESS } from '@solana-program/token-2022';

export const SOL = 'So11111111111111111111111111111111111111112';
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const JUPITER = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4';
const SYSTEM = '11111111111111111111111111111111';
const COMPUTE = 'ComputeBudget111111111111111111111111111111';
export const SLIPPAGE = 50;
export const MAX_COMPUTE = 1400000;
const MAX_U64 = (1n << 64n) - 1n;
const bytes = (data) => getBase64Encoder().encode(data);
const view = (data) => new DataView(data.buffer, data.byteOffset, data.byteLength);
const same = (a, b) => a.length === b.length && a.every((v, i) => b[i] === v);

export class SwapError extends Error {}
export function check(
  condition,
  reason = 'Could not verify this route. Request a new quote or choose another pair.',
) {
  if (!condition) throw new SwapError(reason);
}

export function parseAmount(text, decimals) {
  check(
    typeof text === 'string' && text.length <= 40 && /^(0|[1-9]\d*)(\.\d+)?$/.test(text),
    'Enter a positive amount using digits and a decimal point.',
  );
  const [whole, fraction = ''] = text.split('.');
  check(fraction.length <= decimals, 'Use up to ' + decimals + ' decimal places for this token.');
  const amount = BigInt(whole + fraction.padEnd(decimals, '0'));
  check(amount > 0n && amount <= MAX_U64, 'Enter a nonzero amount within the token limit.');
  return amount;
}

export function displayAmount(amount, decimals) {
  const raw = String(amount).padStart(decimals + 1, '0');
  if (!decimals) return raw;
  const fraction = raw.slice(-decimals).replace(/0+$/, '');
  return raw.slice(0, -decimals) + (fraction ? '.' + fraction : '');
}

function positiveInteger(raw) {
  check(typeof raw === 'string' && /^[1-9]\d{0,19}$/.test(raw) && BigInt(raw) <= MAX_U64);
  return BigInt(raw);
}

export async function verifyMint(owner, token, record) {
  const { mint, decimals, symbol } = token;
  const program = record?.owner;
  const info = record?.data?.parsed?.info;
  check(
    [TOKEN_PROGRAM_ADDRESS, TOKEN_2022_PROGRAM_ADDRESS].includes(program) &&
      record.data.parsed?.type === 'mint' &&
      info?.isInitialized &&
      Number(info.decimals) === decimals &&
      Number.isInteger(decimals) &&
      decimals >= 0 &&
      decimals <= 18,
    'The CoinGecko token details do not match Solana. Choose another pair.',
  );
  const canonical = { SOL, WSOL: SOL, USDC }[symbol.replace(/^\$/, '').toUpperCase()];
  check(
    !canonical || canonical === mint,
    'This token uses a familiar symbol with a different mint. Swapping is disabled.',
  );
  const [ata] = await findAssociatedTokenPda({
    owner: address(owner),
    mint: address(mint),
    tokenProgram: address(program),
  });
  return { ...token, program, ata };
}

function instruction({ programId, accounts, data }, owner) {
  check(accounts.length <= 128 && typeof data === 'string' && data.length <= 1700);
  return {
    programAddress: address(programId),
    accounts: accounts.map(({ pubkey, isSigner, isWritable }) => {
      check(
        typeof isSigner === 'boolean' && typeof isWritable === 'boolean' && (!isSigner || pubkey === owner),
      );
      const role = isSigner
        ? isWritable
          ? AccountRole.WRITABLE_SIGNER
          : AccountRole.READONLY_SIGNER
        : isWritable
          ? AccountRole.WRITABLE
          : AccountRole.READONLY;
      return { address: address(pubkey), role };
    }),
    data: bytes(data),
  };
}

// Jupiter Aggregator v6 IDL. RouteV2 and SharedAccountsRouteV2 carry the
// amounts and slippage before the variable-length route plan.
function checkSwap(ix, { owner, input, output, amount, expected }) {
  check(ix.programAddress === JUPITER);
  const data = view(ix.data);
  check(data.byteLength >= 35);
  const discriminator = data.getBigUint64(0);
  const shared = discriminator === 0xd19853937cfed8e9n;
  check(shared || discriminator === 0xbb64facc31c4af14n);
  const offset = shared ? 9 : 8;
  check(data.getBigUint64(offset, true) === amount && data.getBigUint64(offset + 8, true) === expected);
  check(
    data.getUint16(offset + 16, true) === SLIPPAGE &&
      data.getUint16(offset + 18, true) === 0 &&
      data.getUint16(offset + 20, true) === 0,
  );
  check(data.getUint32(offset + 22, true) > 0);
  const accounts = ix.accounts.map((a) => a.address);
  const start = shared ? 1 : 0;
  check(
    accounts[start] === owner &&
      ix.accounts[start].role >= AccountRole.READONLY_SIGNER &&
      accounts[start + 1] === input.ata &&
      accounts[shared ? 5 : 2] === output.ata,
  );
  const pos = shared ? 6 : 3;
  check(same(accounts.slice(pos, pos + 4), [input.mint, output.mint, input.program, output.program]));
  if (!shared) check(accounts[7] === JUPITER || accounts[7] === output.ata);
}

function routeInstructions(build, intent) {
  const { owner, input, output, amount } = intent;
  const instructions = [];
  let transfer = false,
    sync = false;
  const native = [input, output].find((t) => t.mint === SOL);
  const created = new Set();
  check(build.setupInstructions.length <= 4 && !build.tipInstruction && !build.otherInstructions?.length);
  for (const step of build.setupInstructions) {
    const ix = instruction(step, owner);
    const keys = ix.accounts.map((a) => a.address);
    const data = view(ix.data);
    if (ix.programAddress === ASSOCIATED_TOKEN_PROGRAM_ADDRESS) {
      const token = [input, output].find((t) => t.ata === keys[1]);
      check(
        token &&
          !created.has(token.ata) &&
          same(ix.data, [1]) &&
          same(keys, [owner, token.ata, owner, token.mint, SYSTEM, token.program]),
      );
      created.add(token.ata);
    } else if (ix.programAddress === SYSTEM) {
      // The sole native transfer allowed is the selected input into our own wrapped SOL account.
      check(
        input.mint === SOL &&
          !transfer &&
          same(keys, [owner, input.ata]) &&
          data.byteLength === 12 &&
          data.getUint32(0, true) === 2 &&
          data.getBigUint64(4, true) === amount,
      );
      transfer = true;
    } else {
      check(
        ix.programAddress === TOKEN_PROGRAM_ADDRESS &&
          transfer &&
          !sync &&
          same(keys, [input.ata]) &&
          same(ix.data, [17]),
      );
      sync = true;
    }
    instructions.push(ix);
  }
  check(sync === (input.mint === SOL));
  const swap = instruction(build.swapInstruction, owner);
  checkSwap(swap, intent);
  instructions.push(swap);
  if (native) {
    const close = instruction(build.cleanupInstruction, owner);
    check(
      close.programAddress === TOKEN_PROGRAM_ADDRESS &&
        same(close.data, [9]) &&
        same(
          close.accounts.map((a) => a.address),
          [native.ata, owner, owner],
        ),
    );
    instructions.push(close);
  } else check(!build.cleanupInstruction);
  return instructions;
}

export function verifyBuild(build, { owner, input, output, amount }) {
  check(
    build.transactionVersion === 0 &&
      input.mint !== output.mint &&
      build.inputMint === input.mint &&
      build.outputMint === output.mint &&
      build.swapMode === 'ExactIn' &&
      build.inAmount === String(amount) &&
      build.slippageBps === SLIPPAGE,
  );
  const expected = positiveInteger(build.outAmount);
  const minimum = positiveInteger(build.otherAmountThreshold);
  check(minimum <= expected && minimum >= (expected * BigInt(10000 - SLIPPAGE)) / 10000n);
  const instructions = routeInstructions(build, { owner, input, output, amount, expected });
  const tables = Object.keys(build.addressesByLookupTableAddress || {});
  check(tables.length <= 8 && Array.isArray(build.routePlan) && build.routePlan.length > 0);
  const venues = [...new Set(build.routePlan.map((s) => s.swapInfo.label))];
  check(venues.every((name) => typeof name === 'string' && name.length > 0 && name.length <= 60));
  // Use only a CU price recommendation. Construct fresh compute instructions
  // with an upper bound of 0.001 SOL for the entire priority fee.
  check(build.computeBudgetInstructions.length === 1);
  const price = instruction(build.computeBudgetInstructions[0], owner);
  check(
    price.programAddress === COMPUTE &&
      price.accounts.length === 0 &&
      price.data.length === 9 &&
      price.data[0] === 3,
  );
  const microLamports = view(price.data).getBigUint64(1, true);
  check(
    microLamports * BigInt(MAX_COMPUTE) <= 1000000000000n,
    'The suggested priority fee is too high. Try again later.',
  );
  return { owner, input, output, amount, expected, minimum, venues, tables, price, instructions };
}

export function compileSwap(route, blockhash, lookupTables, units) {
  check(Number.isSafeInteger(units) && units > 0 && units <= MAX_COMPUTE);
  const limit = new Uint8Array(5);
  limit[0] = 2;
  view(limit).setUint32(1, units, true);
  let message = createTransactionMessage({ version: 0 });
  message = setTransactionMessageFeePayer(route.owner, message);
  message = setTransactionMessageLifetimeUsingBlockhash(blockhash, message);
  message = appendTransactionMessageInstructions(
    [{ programAddress: COMPUTE, accounts: [], data: limit }, route.price, ...route.instructions],
    message,
  );
  // Always use addresses read from the on-chain tables instead of trusting
  // the provider's mapping of account indexes to addresses.
  message = compressTransactionMessageUsingAddressLookupTables(message, lookupTables);
  const tx = compileTransaction(message);
  assertIsTransactionWithinSizeLimit(tx);
  check(same(Object.keys(tx.signatures), [route.owner]));
  return { wire: getTransactionEncoder().encode(tx), message: tx.messageBytes };
}

export async function verifiedSignature(unsigned, signed, owner) {
  // One short-vector length byte, one 64-byte signature, then the exact reviewed message.
  check(
    signed instanceof Uint8Array &&
      signed.length === unsigned.wire.length &&
      signed[0] === 1 &&
      same(signed.subarray(65), unsigned.message),
    'The wallet changed the transaction. Nothing was submitted.',
  );
  const signature = signed.slice(1, 65);
  check(
    await verifySignature(await getPublicKeyFromAddress(owner), signature, unsigned.message),
    'The signature did not match the linked wallet. Nothing was submitted.',
  );
  return getBase58Decoder().decode(signature);
}
