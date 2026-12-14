// Synthetic, deliberately non-executable instruction plan. No live blockhash,
// credentials or network transport are used by the signing tests.
import { generateKeyPairSync, sign } from 'node:crypto';
import { getBase58Decoder, getBase58Encoder } from '@solana/kit';
import {
  findAssociatedTokenPda,
  TOKEN_PROGRAM_ADDRESS,
  ASSOCIATED_TOKEN_PROGRAM_ADDRESS,
} from '@solana-program/token';

const encode = (data) => getBase58Decoder().decode(data);
const decode = (address) => getBase58Encoder().encode(address);
const SYSTEM = '11111111111111111111111111111111';
export const base = { symbol: 'SOL', decimals: 9, mint: 'So11111111111111111111111111111111111111112' };
export const quote = { symbol: 'USDC', decimals: 6, mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v' };
const program = TOKEN_PROGRAM_ADDRESS;
const ix = (programId, keys, buffer) => ({
  programId,
  accounts: keys.map(([pubkey, isSigner = false, isWritable = false]) => ({ pubkey, isSigner, isWritable })),
  data: Buffer.from(buffer).toString('base64'),
});

export async function fixture() {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const owner = encode(publicKey.export({ format: 'der', type: 'spki' }).subarray(-32));
  async function derive(token) {
    const [ata] = await findAssociatedTokenPda({ owner, mint: token.mint, tokenProgram: program });
    return { ...token, program, ata };
  }
  const input = await derive(base),
    output = await derive(quote);
  const wallet = [owner, true, true],
    ownerKey = [owner],
    wrapped = [input.ata, false, true],
    receiving = [output.ata, false, true];
  const amount = 10000000n,
    expected = 600000n;
  const transfer = Buffer.alloc(12);
  transfer.writeUInt32LE(2);
  transfer.writeBigUInt64LE(amount, 4);
  const swap = Buffer.alloc(40);
  swap.writeBigUInt64BE(0xbb64facc31c4af14n);
  swap.writeBigUInt64LE(amount, 8);
  swap.writeBigUInt64LE(expected, 16);
  swap.writeUInt16LE(50, 24);
  swap.writeUInt32LE(1, 30);
  const jupiter = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4';
  const setup = (dest, mint) =>
    ix(ASSOCIATED_TOKEN_PROGRAM_ADDRESS, [wallet, dest, ownerKey, [mint], [SYSTEM], [program]], [1]);
  const build = {
    inAmount: String(amount),
    outAmount: String(expected),
    otherAmountThreshold: '597000',
    swapMode: 'ExactIn',
    inputMint: input.mint,
    outputMint: output.mint,
    transactionVersion: 0,
    slippageBps: 50,
    computeBudgetInstructions: [
      ix('ComputeBudget111111111111111111111111111111', [], [3, 0, 0, 0, 0, 0, 0, 0, 0]),
    ],
    routePlan: [{ swapInfo: { label: 'Fixture' } }],
    setupInstructions: [
      setup(wrapped, input.mint),
      ix(SYSTEM, [wallet, wrapped], transfer),
      ix(program, [wrapped], [17]),
      setup(receiving, output.mint),
    ],
    swapInstruction: ix(
      jupiter,
      [
        [owner, true],
        wrapped,
        receiving,
        [input.mint],
        [output.mint],
        [program],
        [program],
        [jupiter],
        [SYSTEM],
        [jupiter],
      ],
      swap,
    ),
    cleanupInstruction: ix(program, [wrapped, ownerKey, [owner, true]], [9]),
    otherInstructions: [],
    addressesByLookupTableAddress: {},
  };
  const state = { requests: [], broadcasts: 0, signatures: 0 };
  const token = Buffer.alloc(165);
  token.set(decode(output.mint));
  token.set(decode(owner), 32);
  token.writeBigUInt64LE(expected, 64);
  token[108] = 1;
  const system = (lamports) => ({
    lamports,
    owner: SYSTEM,
    executable: false,
    rentEpoch: 0,
    space: 0,
    data: ['', 'base64'],
  });
  const before = [system(500000000), null, null];
  const after = [
    system(500000000 - Number(amount) - 5000 - 2039280),
    null,
    {
      owner: program,
      lamports: 2039280,
      data: [token.toString('base64'), 'base64'],
      space: 165,
      rentEpoch: 0,
      executable: false,
    },
  ];
  const signature = (bytes) => sign(null, bytes, privateKey);
  const signTransaction = (wire) => {
    state.signatures++;
    const signed = Buffer.from(wire);
    signature(signed.subarray(65)).copy(signed, 1);
    return new Uint8Array(signed);
  };
  const response = (value) => ({ context: { slot: 1 }, value });
  const answer = (method, params = []) => {
    state.requests.push(method);
    if (method === 'getGenesisHash') return '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d';
    if (method === 'getMultipleAccounts') {
      if (params[1].encoding === 'jsonParsed')
        return response(
          [base, quote].map(({ decimals }) => ({
            owner: program,
            lamports: 1000,
            space: 82,
            executable: false,
            rentEpoch: 0,
            data: {
              parsed: { type: 'mint', info: { isInitialized: true, decimals } },
              program: 'spl-token',
              space: 82,
            },
          })),
        );
      return response(before);
    }
    if (method === 'getFeeForMessage') return response(5000);
    if (method === 'getLatestBlockhash') return response({ blockhash: SYSTEM, lastValidBlockHeight: 300 });
    if (method === 'simulateTransaction')
      return response({ err: null, unitsConsumed: 105000, accounts: after, logs: [] });
    if (method === 'sendTransaction') {
      state.broadcasts++;
      const wire = Buffer.from(params[0], 'base64');
      return encode(wire.subarray(1, 65));
    }
    if (method === 'getSignatureStatuses')
      return response([
        { err: null, slot: 1, confirmations: 1, confirmationStatus: 'confirmed', status: { Ok: null } },
      ]);
    throw Error('No network request permitted for ' + method);
  };
  const rpc = new Proxy(
    {},
    {
      get:
        (_, method) =>
        (...args) => ({ send: async () => answer(method, args) }),
    },
  );
  return {
    owner,
    input,
    output,
    build,
    amount,
    expected,
    before,
    after,
    signature,
    signTransaction,
    state,
    answer,
    rpc,
  };
}
