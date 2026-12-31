// secp256k1 ECDSA sign/recover + Ethereum address — zero dependency (BigInt).
// Deterministic RFC 6979 nonces via HMAC-SHA256 (node:crypto). Low-S enforced.
import { createHmac } from 'node:crypto';
import { keccak256 } from './keccak.mjs';

const P = 0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2fn;
const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const G = {
  x: 0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n,
  y: 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n,
};
const mod = (a, m = P) => ((a % m) + m) % m;
function powmod(base, exp, m) {
  let r = 1n; base = mod(base, m);
  while (exp > 0n) { if (exp & 1n) r = (r * base) % m; base = (base * base) % m; exp >>= 1n; }
  return r;
}
const inv = (a, m = P) => powmod(a, m - 2n, m);

function pointAdd(a, b) {
  if (!a) return b; if (!b) return a;
  if (a.x === b.x && mod(a.y + b.y) === 0n) return null;
  const lambda = a.x === b.x && a.y === b.y
    ? mod(3n * a.x * a.x * inv(2n * a.y))
    : mod((b.y - a.y) * inv(b.x - a.x));
  const x = mod(lambda * lambda - a.x - b.x);
  return { x, y: mod(lambda * (a.x - x) - a.y) };
}
function pointMul(k, point = G) {
  let r = null; let add = point; k = mod(k, N);
  while (k > 0n) { if (k & 1n) r = pointAdd(r, add); add = pointAdd(add, add); k >>= 1n; }
  return r;
}
export const hexToBigInt = (h) => BigInt(h.startsWith('0x') ? h : '0x' + h);
export const bigIntTo32 = (v) => Buffer.from(v.toString(16).padStart(64, '0'), 'hex');

export function privateKeyToAddress(privHex) {
  const pub = pointMul(hexToBigInt(privHex));
  const hash = keccak256(Buffer.concat([bigIntTo32(pub.x), bigIntTo32(pub.y)]));
  return '0x' + hash.subarray(12).toString('hex');
}

function rfc6979(priv, digest) {
  const bx = Buffer.concat([bigIntTo32(priv), bigIntTo32(mod(BigInt('0x' + digest.toString('hex')), N))]);
  let v = Buffer.alloc(32, 0x01); let k = Buffer.alloc(32, 0x00);
  const hmac = (key, data) => createHmac('sha256', key).update(data).digest();
  k = hmac(k, Buffer.concat([v, Buffer.from([0x00]), bx])); v = hmac(k, v);
  k = hmac(k, Buffer.concat([v, Buffer.from([0x01]), bx])); v = hmac(k, v);
  for (;;) {
    v = hmac(k, v);
    const candidate = BigInt('0x' + v.toString('hex'));
    if (candidate >= 1n && candidate < N) return candidate;
    k = hmac(k, Buffer.concat([v, Buffer.from([0x00])])); v = hmac(k, v);
  }
}

/** Sign a 32-byte digest. Returns {r,s,v,signature} with v in {27,28}. */
export function signDigest(privHex, digest) {
  const priv = hexToBigInt(privHex);
  if (priv < 1n || priv >= N) throw new Error('invalid private key');
  const z = BigInt('0x' + digest.toString('hex'));
  const k = rfc6979(priv, digest);
  const R = pointMul(k);
  const r = mod(R.x, N);
  let recovery = Number(R.y & 1n) | (R.x >= N ? 2 : 0);
  let s = mod(inv(k, N) * (z + r * priv), N);
  if (s > N / 2n) { s = N - s; recovery ^= 1; }
  const signature = '0x' + Buffer.concat([bigIntTo32(r), bigIntTo32(s), Buffer.from([27 + recovery])]).toString('hex');
  return { r, s, v: 27 + recovery, signature };
}

/** Recover signer address from digest + 65-byte signature (for tests/audit). */
export function recoverAddress(digest, signatureHex) {
  const sig = Buffer.from(signatureHex.replace(/^0x/, ''), 'hex');
  const r = BigInt('0x' + sig.subarray(0, 32).toString('hex'));
  const s = BigInt('0x' + sig.subarray(32, 64).toString('hex'));
  const recovery = sig[64] - 27;
  const x = r + BigInt(recovery >> 1) * N;
  if (x >= P) throw new Error('recovery x out of range');
  const ySq = mod(x * x * x + 7n);
  let y = powmod(ySq, (P + 1n) / 4n, P);
  if (Number(y & 1n) !== (recovery & 1)) y = P - y;
  const z = mod(BigInt('0x' + digest.toString('hex')), N);
  const rInv = inv(r, N);
  const pub = pointAdd(pointMul(mod(-z * rInv, N)), pointMul(mod(s * rInv, N), { x, y }));
  const hash = keccak256(Buffer.concat([bigIntTo32(pub.x), bigIntTo32(pub.y)]));
  return '0x' + hash.subarray(12).toString('hex');
}
