import test from 'node:test';
import assert from 'node:assert/strict';
import { TOKEN_2022_PROGRAM_ADDRESS } from '@solana-program/token-2022';
import { displayAmount, parseAmount } from '../app/swap-transaction.js';
import { verifyBuild, verifyMint } from '../app/swap-transaction.js';
import { quoteSwap, swapStatus, verifySimulation } from '../app/jupiter.js';
import { fixture } from './wallet-fixture.js';

test('token amount parsing preserves every atomic unit and rejects rounding and overflow', () => {
  assert.equal(parseAmount('0.000000001', 9), 1n);
  assert.equal(parseAmount('18446744073709551615', 0), 2n ** 64n - 1n);
  assert.equal(displayAmount(11111111111111111111n, 18), '11.111111111111111111');
  assert.equal(displayAmount(1n, 9), '0.000000001');
  assert.equal(displayAmount(1230000n, 6), '1.23');
  for (const text of [
    '0',
    '0.0',
    '-1',
    '2e4',
    ' 1',
    '3.0000000001',
    '01',
    '0x02',
    'NaN',
    '1,500',
    '18446744073.709551616',
  ])
    assert.throws(() => parseAmount(text, 9));
});

test('mint ownership accepts both public Solana token programs and rejects unrelated accounts', async () => {
  const f = await fixture();
  const mint = f.answer('getMultipleAccounts', [[f.input.mint], { encoding: 'jsonParsed' }]).value[0];
  assert.deepEqual(await verifyMint(f.owner, f.input, mint), f.input);
  const extensions = { ...mint, owner: TOKEN_2022_PROGRAM_ADDRESS };
  const verified = await verifyMint(f.owner, f.input, extensions);
  assert.equal(verified.program, extensions.owner);
  assert.notEqual(verified.ata, f.input.ata);
  await assert.rejects(verifyMint(f.owner, f.input, { ...mint, owner: f.owner }), /do not match/);
});

test('a Jupiter plan cannot change the signer, mints, wrapped SOL transfer, minimum, program or fees', async () => {
  const f = await fixture();
  const ok = verifyBuild(f.build, f);
  assert.equal(ok.minimum, 597000n);
  const tamper = (field, at, data) => {
    const raw = Buffer.from(field.data, 'base64');
    raw[at] = data;
    field.data = raw.toString('base64');
  };
  for (const change of [
    (b) => (b.slippageBps = 400),
    (b) => (b.inAmount = '100000000'),
    (b) => (b.outputMint = f.input.mint),
    (b) => (b.otherAmountThreshold = '596999'),
    (b) => (b.setupInstructions[1].accounts[1].pubkey = f.output.ata),
    (b) => tamper(b.setupInstructions[1], 4, 55),
    (b) => b.otherInstructions.push(b.setupInstructions[1]),
    (b) => (b.tipInstruction = b.setupInstructions[1]),
    (b) => (b.swapInstruction.programId = f.output.ata),
    (b) => (b.swapInstruction.accounts[2].pubkey = f.input.ata),
    (b) => (b.swapInstruction.accounts[0].isSigner = false),
    (b) => (b.swapInstruction.accounts[5].isSigner = true),
    (b) => (b.swapInstruction.accounts[3].pubkey = f.output.mint),
    (b) => (b.swapInstruction.accounts[7].pubkey = f.input.ata),
    (b) => tamper(b.swapInstruction, 24, 67),
    (b) => tamper(b.swapInstruction, 26, 10),
    (b) => tamper(b.swapInstruction, 8, 0),
    (b) => tamper(b.swapInstruction, 16, 0),
    (b) => tamper(b.swapInstruction, 0, 0),
    (b) => (b.cleanupInstruction.accounts[1].pubkey = f.output.ata),
    (b) => tamper(b.computeBudgetInstructions[0], 8, 1),
  ]) {
    const build = structuredClone(f.build);
    change(build);
    assert.throws(() => verifyBuild(build, f), String(change));
  }
  const mint = f.answer('getMultipleAccounts', [[f.input.mint], { encoding: 'jsonParsed' }]).value[0];
  await assert.rejects(verifyMint(f.owner, { ...f.input, decimals: 3 }, mint), /do not match/);
  await assert.rejects(verifyMint(f.owner, { ...f.input, mint: f.output.mint }, mint), /different mint/);
});

test('simulation must account for all SOL spent and deliver at least the quoted minimum to the user', async () => {
  const f = await fixture();
  const route = verifyBuild(f.build, f);
  assert.deepEqual(verifySimulation(route, f.before, f.after, 5000n), {
    rent: 2039280n,
    received: f.expected,
  });
  assert.throws(() => verifySimulation(route, f.before, f.after, 1005001n), /safety limit/);
  const after = structuredClone(f.after);
  after[0].lamports--;
  assert.throws(() => verifySimulation(route, f.before, after, 5000n), /changes/);
  const raw = Buffer.from(f.after[2].data[0], 'base64');
  raw.writeBigUInt64LE(596999n, 64);
  f.after[2].data[0] = raw.toString('base64');
  assert.throws(() => verifySimulation(route, f.before, f.after, 5000n), /changes/);
  raw[32] ^= 1;
  f.after[2].data[0] = raw.toString('base64');
  assert.throws(() => verifySimulation(route, f.before, f.after, 5000n), /verified/);
});

async function setup(t) {
  const f = await fixture();
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    const u = new URL(url);
    assert.equal(u.origin + u.pathname, 'https://api.jup.ag/swap/v2/build');
    assert.equal(opts.credentials, 'omit');
    assert.equal(opts.redirect, 'error');
    assert.equal(u.searchParams.get('taker'), f.owner);
    assert.equal(u.searchParams.get('amount'), '10000000');
    return Response.json(f.build);
  });
  const quote = () => quoteSwap({ ...f, text: '0.01' });
  const input = {
    wallet: { address: f.owner, signTransaction: f.signTransaction },
    active: () => true,
    verifyAccount: async () => {},
    onSubmit: () => {},
  };
  return { f, quote, input };
}

test('a quote allows one signature and one submission, with a fresh ownership check before and after signing', async (t) => {
  const { f, quote, input } = await setup(t);
  const q = await quote();
  assert.equal(f.state.broadcasts, 0);
  assert.equal(f.state.signatures, 0);
  let checks = 0;
  const approval = {
    ...input,
    verifyAccount: async () => {
      checks++;
    },
  };
  const [one, two] = await Promise.allSettled([q.approve(approval), q.approve(approval)]);
  assert.equal(one.status, 'fulfilled');
  assert.equal(one.value.status, 'sent');
  assert.equal(await swapStatus(f.rpc, one.value.signature), 'confirmed');
  assert.match(two.reason.message, /each approval/);
  assert.equal(checks, 2);
  assert.equal(f.state.broadcasts, 1);
  assert.equal(f.state.signatures, 1);
});

test('cancellation, a wallet switch, expiry, a modified message or an invalid signature never broadcasts', async (t) => {
  const { f, quote, input } = await setup(t);
  const sign = (fn) => ({ ...input, wallet: { ...input.wallet, signTransaction: fn } });
  await assert.rejects(
    (await quote()).approve(
      sign(() => {
        throw Error();
      }),
    ),
    /cancelled/,
  );
  await assert.rejects(
    (await quote()).approve(
      sign((bytes) => {
        bytes[99] ^= 1;
        return f.signTransaction(bytes);
      }),
    ),
    /changed the transaction/,
  );
  await assert.rejects((await quote()).approve(sign((bytes) => bytes)), /signature/);
  await assert.rejects((await quote()).approve({ ...input, active: () => false }), /account changed/);
  let checks = 0;
  await assert.rejects(
    (await quote()).approve({
      ...input,
      verifyAccount: () => {
        if (++checks > 1) throw Error('session revoked');
      },
    }),
    /session revoked/,
  );
  const q = await quote();
  t.mock.method(Date, 'now', () => q.expires);
  await assert.rejects(q.approve(input), /expired/);
  assert.equal(f.state.broadcasts, 0);
});

test('insufficient funds have no approval path and an ambiguous submission is never automatically retried', async (t) => {
  const { f, quote, input } = await setup(t);
  f.before[0].lamports = 0;
  const empty = await quote();
  assert.match(empty.warning, /Insufficient/);
  assert.equal(empty.approve, undefined);
  f.before[0].lamports = 500000000;
  const send = f.rpc.sendTransaction;
  f.rpc = new Proxy(f.rpc, {
    get: (target, name) =>
      name === 'sendTransaction'
        ? (...args) => ({
            send: async () => {
              await send(...args).send();
              throw Error('timeout');
            },
          })
        : target[name],
  });
  const q = await quote();
  const result = await q.approve(input);
  assert.equal(result.status, 'unknown');
  assert.ok(result.signature);
  await assert.rejects(q.approve(input));
  assert.equal(f.state.broadcasts, 1);
});
