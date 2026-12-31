// x402 v2 client for the `exact` EVM scheme (EIP-3009 transferWithAuthorization).
// Flow: unpaid POST -> 402 + PAYMENT-REQUIRED -> policy check -> sign EIP-712
// authorization (exact amount, exact recipient, short validity, random nonce)
// -> retry with PAYMENT-SIGNATURE -> PAYMENT-RESPONSE carries settlement tx.
// The facilitator submits on-chain and pays gas; payer needs USDC only.
import { randomBytes } from 'node:crypto';
import { keccak256 } from './keccak.mjs';
import { signDigest, privateKeyToAddress, bigIntTo32 } from './secp256k1.mjs';

export const decodeHeaderJson = (value) => JSON.parse(Buffer.from(value, 'base64').toString('utf8'));
export const encodeHeaderJson = (obj) => Buffer.from(JSON.stringify(obj), 'utf8').toString('base64');

const padAddress = (addr) => Buffer.concat([Buffer.alloc(12), Buffer.from(addr.replace(/^0x/, ''), 'hex')]);
const uint256 = (v) => bigIntTo32(BigInt(v));

/** EIP-712 digest for TransferWithAuthorization under the token domain. */
export function transferAuthorizationDigest({ token, chainId, name, version, authorization }) {
  const domainTypeHash = keccak256('EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)');
  const domainSeparator = keccak256(Buffer.concat([
    domainTypeHash, keccak256(name), keccak256(version), uint256(chainId), padAddress(token),
  ]));
  const typeHash = keccak256('TransferWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)');
  const structHash = keccak256(Buffer.concat([
    typeHash,
    padAddress(authorization.from),
    padAddress(authorization.to),
    uint256(authorization.value),
    uint256(authorization.validAfter),
    uint256(authorization.validBefore),
    Buffer.from(authorization.nonce.replace(/^0x/, ''), 'hex'),
  ]));
  return keccak256(Buffer.concat([Buffer.from([0x19, 0x01]), domainSeparator, structHash]));
}

/** Build + sign the PaymentPayload for one accepted requirement. Pure/offline. */
export function buildPaymentPayload({ privateKey, requirement, resource, nowSeconds, nonceHex }) {
  const from = privateKeyToAddress(privateKey);
  const chainId = Number(String(requirement.network).split(':')[1]);
  const validAfter = nowSeconds - 60;
  const validBefore = nowSeconds + Math.min(Number(requirement.maxTimeoutSeconds) || 120, 300);
  const authorization = {
    from,
    to: requirement.payTo,
    value: String(requirement.amount),
    validAfter: String(validAfter),
    validBefore: String(validBefore),
    nonce: nonceHex || '0x' + randomBytes(32).toString('hex'),
  };
  const digest = transferAuthorizationDigest({
    token: requirement.asset, chainId,
    name: requirement.extra.name, version: String(requirement.extra.version),
    authorization,
  });
  const { signature } = signDigest(privateKey, digest);
  return {
    paymentPayload: {
      x402Version: 2,
      resource,
      accepted: requirement,
      payload: { signature, authorization },
    },
    authorization, digest: '0x' + digest.toString('hex'),
  };
}

/** Unpaid probe: returns {status, paymentRequired} without signing anything. */
export async function probe(url, body, fetchFn = fetch) {
  const res = await fetchFn(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const header = res.headers.get('payment-required');
  let paymentRequired = null;
  if (header) paymentRequired = decodeHeaderJson(header);
  else if (res.status === 402) paymentRequired = await res.clone().json().catch(() => null);
  return { status: res.status, paymentRequired, response: res };
}

/** Paid call. Caller MUST policy-check the requirement before invoking. */
export async function payAndCall({ url, body, privateKey, requirement, resource, fetchFn = fetch, nowSeconds = Math.floor(Date.now() / 1000) }) {
  const { paymentPayload, authorization } = buildPaymentPayload({ privateKey, requirement, resource, nowSeconds });
  const res = await fetchFn(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'PAYMENT-SIGNATURE': encodeHeaderJson(paymentPayload) },
    body: JSON.stringify(body),
  });
  const settlementHeader = res.headers.get('payment-response') || res.headers.get('x-payment-response');
  const settlement = settlementHeader ? decodeHeaderJson(settlementHeader) : null;
  const data = await res.json().catch(() => null);
  return { status: res.status, settlement, data, authorization };
}
