import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keccak256Hex } from '../src/keccak.mjs';
import { privateKeyToAddress, signDigest, recoverAddress } from '../src/secp256k1.mjs';
import { checkRequirement, selectRequirement, BASE_USDC } from '../src/policy.mjs';
import { buildPaymentPayload, transferAuthorizationDigest, decodeHeaderJson, encodeHeaderJson } from '../src/x402.mjs';
import { findUsdcTransfer, TRANSFER_TOPIC } from '../src/verify.mjs';

// Live 402 terms captured 2026-12-31 from POST /shim/lifi/chains (unpaid probe).
const LIVE_REQ = {
  scheme: 'exact', network: 'eip155:8453', amount: '1000', asset: BASE_USDC,
  payTo: '0x29A57013BbF3fDBE2cCD6D3612FD45fd7ef27984', maxTimeoutSeconds: 120,
  extra: { name: 'USD Coin', version: '2' },
};
const URL_ = 'https://api.vapinetwork.ai/shim/lifi/chains';
const TEST_KEY = '0x' + '00'.repeat(31) + '01'; // public test vector key, never funded

test('keccak256 known vectors', () => {
  assert.equal(keccak256Hex(''), '0x' + 'c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470');
  assert.equal(keccak256Hex('abc'), '0x4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45');
});

test('address derivation known vector (privkey 1)', () => {
  assert.equal(privateKeyToAddress(TEST_KEY).toLowerCase(), '0x7e5f4552091a69125d5dfcb7b8c2659029395bdf');
});

test('sign + recover roundtrip, deterministic RFC6979, low-S', () => {
  const digest = Buffer.from(keccak256Hex('routescout').slice(2), 'hex');
  const a = signDigest(TEST_KEY, digest);
  const b = signDigest(TEST_KEY, digest);
  assert.equal(a.signature, b.signature);
  assert.equal(recoverAddress(digest, a.signature).toLowerCase(), privateKeyToAddress(TEST_KEY).toLowerCase());
  assert.ok(a.s <= 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n / 2n);
});

test('policy approves live terms, rejects every tampering', () => {
  assert.equal(checkRequirement(LIVE_REQ, URL_).ok, true);
  const bad = [
    { ...LIVE_REQ, amount: '2001' },                       // over cap
    { ...LIVE_REQ, amount: '1000000' },                    // 1 USDC bait
    { ...LIVE_REQ, network: 'eip155:1' },                  // wrong chain
    { ...LIVE_REQ, asset: '0x0000000000000000000000000000000000000000' },
    { ...LIVE_REQ, payTo: '0x000000000000000000000000000000000000dEaD' }, // recipient swap
    { ...LIVE_REQ, scheme: 'upto' },
    { ...LIVE_REQ, extra: { name: 'USD Coin', version: '1' } },
    { ...LIVE_REQ, maxTimeoutSeconds: 99999 },
  ];
  for (const req of bad) assert.equal(checkRequirement(req, URL_).ok, false, JSON.stringify(req));
  assert.equal(checkRequirement(LIVE_REQ, 'https://evil.example/shim/lifi/chains').ok, false);
});

test('selectRequirement picks cheapest passing, rejects wrong version', () => {
  const pr = { x402Version: 2, accepts: [{ ...LIVE_REQ, amount: '2000' }, LIVE_REQ] };
  assert.equal(selectRequirement(pr, URL_).requirement.amount, '1000');
  assert.equal(selectRequirement({ x402Version: 1, accepts: [LIVE_REQ] }, URL_).ok, false);
  assert.equal(selectRequirement({ x402Version: 2, accepts: [] }, URL_).ok, false);
});

test('payment payload: exact amount/recipient, signature recovers to payer', () => {
  const { paymentPayload, authorization, digest } = buildPaymentPayload({
    privateKey: TEST_KEY, requirement: LIVE_REQ,
    resource: { url: URL_ }, nowSeconds: 1_800_000_000,
    nonceHex: '0x' + 'ab'.repeat(32),
  });
  assert.equal(paymentPayload.x402Version, 2);
  assert.equal(authorization.value, '1000');
  assert.equal(authorization.to, LIVE_REQ.payTo);
  assert.equal(Number(authorization.validBefore) - 1_800_000_000, 120);
  const recovered = recoverAddress(Buffer.from(digest.slice(2), 'hex'), paymentPayload.payload.signature);
  assert.equal(recovered.toLowerCase(), authorization.from.toLowerCase());
  // header codec roundtrip
  assert.deepEqual(decodeHeaderJson(encodeHeaderJson(paymentPayload)), paymentPayload);
  // digest changes if amount is tampered (signature cannot be reused for more)
  const tampered = transferAuthorizationDigest({
    token: LIVE_REQ.asset, chainId: 8453, name: 'USD Coin', version: '2',
    authorization: { ...authorization, value: '2000' },
  });
  assert.notEqual('0x' + tampered.toString('hex'), digest);
});

test('settlement verification finds only exact USDC transfer', () => {
  const from = '0x1111111111111111111111111111111111111111';
  const receipt = {
    status: '0x1',
    logs: [{
      address: BASE_USDC,
      topics: [TRANSFER_TOPIC,
        '0x' + '0'.repeat(24) + from.slice(2),
        '0x' + '0'.repeat(24) + LIVE_REQ.payTo.slice(2).toLowerCase()],
      data: '0x' + (1000n).toString(16).padStart(64, '0'),
    }],
  };
  assert.ok(findUsdcTransfer(receipt, { from, to: LIVE_REQ.payTo, value: '1000' }));
  assert.equal(findUsdcTransfer(receipt, { from, to: LIVE_REQ.payTo, value: '999' }), null);
  assert.equal(findUsdcTransfer({ ...receipt, status: '0x0' }, { from, to: LIVE_REQ.payTo, value: '1000' }), null);
});
