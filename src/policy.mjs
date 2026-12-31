// Spending policy: the agent NEVER signs unless every check passes.
// The live 402 challenge is authoritative for price/recipient, but the
// policy is authoritative for whether this wallet may pay it at all.
export const BASE_USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
export const BASE_NETWORK = 'eip155:8453';

export const DEFAULT_POLICY = Object.freeze({
  maxAmountAtomic: 2000n,          // hard cap: 0.002 USDC per call
  allowedNetworks: [BASE_NETWORK], // Base mainnet only
  allowedAssets: [BASE_USDC],      // native Base USDC only
  allowedHosts: ['api.vapinetwork.ai'],
  // payTo is pinned after first live verification; a changed recipient
  // must be re-approved by a human, never silently accepted.
  allowedPayTo: ['0x29a57013bbf3fdbe2ccd6d3612fd45fd7ef27984'],
  maxTimeoutSeconds: 300,
});

const lc = (s) => String(s || '').toLowerCase();

/** Validate one `accepts[]` entry. Returns {ok, reasons[]} — never throws. */
export function checkRequirement(req, resourceUrl, policy = DEFAULT_POLICY) {
  const reasons = [];
  if (!req || typeof req !== 'object') return { ok: false, reasons: ['missing requirement'] };
  if (req.scheme !== 'exact') reasons.push(`scheme ${req.scheme} != exact`);
  if (!policy.allowedNetworks.includes(req.network)) reasons.push(`network ${req.network} not allowed`);
  if (!policy.allowedAssets.includes(lc(req.asset))) reasons.push(`asset ${req.asset} not allowed`);
  let amount;
  try { amount = BigInt(req.amount); } catch { reasons.push(`amount ${req.amount} not an integer`); }
  if (amount !== undefined) {
    if (amount <= 0n) reasons.push('amount must be positive');
    if (amount > policy.maxAmountAtomic) reasons.push(`amount ${amount} exceeds cap ${policy.maxAmountAtomic} atomic USDC`);
  }
  if (policy.allowedPayTo.length && !policy.allowedPayTo.includes(lc(req.payTo))) {
    reasons.push(`payTo ${req.payTo} not in pinned allowlist`);
  }
  if (Number(req.maxTimeoutSeconds) > policy.maxTimeoutSeconds) {
    reasons.push(`maxTimeoutSeconds ${req.maxTimeoutSeconds} exceeds ${policy.maxTimeoutSeconds}`);
  }
  if (req.extra?.name !== 'USD Coin' || String(req.extra?.version) !== '2') {
    reasons.push(`unexpected EIP-712 domain extra ${JSON.stringify(req.extra)}`);
  }
  try {
    const host = new URL(resourceUrl).hostname;
    if (!policy.allowedHosts.includes(host)) reasons.push(`host ${host} not allowed`);
  } catch { reasons.push(`bad resource url ${resourceUrl}`); }
  return { ok: reasons.length === 0, reasons, amountAtomic: amount?.toString() };
}

/** Pick the cheapest policy-passing requirement, or explain every rejection. */
export function selectRequirement(paymentRequired, resourceUrl, policy = DEFAULT_POLICY) {
  if (paymentRequired?.x402Version !== 2) {
    return { ok: false, reasons: [`x402Version ${paymentRequired?.x402Version} != 2`] };
  }
  const accepts = Array.isArray(paymentRequired.accepts) ? paymentRequired.accepts : [];
  if (!accepts.length) return { ok: false, reasons: ['no accepts[] in 402 challenge'] };
  const checked = accepts.map((req) => ({ req, ...checkRequirement(req, resourceUrl, policy) }));
  const passing = checked.filter((c) => c.ok).sort((a, b) => Number(BigInt(a.req.amount) - BigInt(b.req.amount)));
  if (!passing.length) return { ok: false, reasons: checked.flatMap((c) => c.reasons), checked };
  return { ok: true, requirement: passing[0].req, checked };
}

export const atomicToUsdc = (atomic) => (Number(BigInt(atomic)) / 1e6).toFixed(6).replace(/0+$/, '').replace(/\.$/, '.0');
