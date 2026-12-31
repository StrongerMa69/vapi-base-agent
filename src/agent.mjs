#!/usr/bin/env node
// RouteScout — autonomous Base agent that buys LI.FI route intelligence
// through vAPI Call (x402, Base USDC) under a hard spending policy.
//
//   node src/agent.mjs --probe            FREE: unpaid 402 probe + policy decision (default)
//   node src/agent.mjs --pay              PAID: sign + settle ONE call (needs env below)
//   node src/agent.mjs --goal chains|tools|connections
//
// --pay requires ALL of: PRIVATE_KEY env, CONFIRM_PAY=exact-amount env,
// and a live 402 challenge that passes src/policy.mjs. It refuses otherwise.
// Utility: after a paid LI.FI response the agent ranks bridgeable chains and
// writes proof.json (settlement + independent Base RPC verification) and
// brief.md (route-intelligence summary) for downstream agent decisions.
import { writeFileSync } from 'node:fs';
import { probe, payAndCall } from './x402.mjs';
import { selectRequirement, atomicToUsdc, DEFAULT_POLICY } from './policy.mjs';
import { verifySettlement, usdcBalance } from './verify.mjs';
import { privateKeyToAddress } from './secp256k1.mjs';

const GOALS = {
  chains: { path: '/shim/lifi/chains', body: { chainTypes: ['EVM', 'SVM'] }, why: 'which chains LI.FI can bridge between' },
  tools: { path: '/shim/lifi/tools', body: {}, why: 'which bridges/exchanges LI.FI routes through' },
  connections: { path: '/shim/lifi/connections', body: { fromChain: 8453, toChain: 1 }, why: 'Base -> Ethereum bridge connections' },
};
const args = process.argv.slice(2);
const goalName = args.includes('--goal') ? args[args.indexOf('--goal') + 1] : 'chains';
const goal = GOALS[goalName];
if (!goal) { console.error(`unknown goal ${goalName}; use ${Object.keys(GOALS).join('|')}`); process.exit(2); }
const url = `https://api.vapinetwork.ai${goal.path}`;
const pay = args.includes('--pay');
const log = (step, msg) => console.log(`[${step}] ${msg}`);

function summarizeChains(data) {
  const chains = data?.chains || data?.data?.chains || (Array.isArray(data) ? data : []);
  if (!Array.isArray(chains) || !chains.length) return null;
  const names = chains.map((c) => c.name || c.key || c.id).filter(Boolean);
  return { chainCount: chains.length, sample: names.slice(0, 12), hasBase: names.some((n) => /base/i.test(String(n))) };
}

async function main() {
  log('goal', `${goalName}: ${goal.why}`);
  log('probe', `POST ${url} (unpaid)`);
  const { status, paymentRequired } = await probe(url, goal.body);
  log('probe', `HTTP ${status}`);
  if (status !== 402 || !paymentRequired) {
    console.error('Expected a 402 x402 challenge; aborting without signing.');
    process.exit(1);
  }
  const decision = selectRequirement(paymentRequired, url);
  const req = paymentRequired.accepts?.[0];
  log('terms', `scheme=${req.scheme} network=${req.network} amount=${req.amount} atomic (${atomicToUsdc(req.amount)} USDC) asset=${req.asset} payTo=${req.payTo} timeout=${req.maxTimeoutSeconds}s`);
  log('policy', `cap=${DEFAULT_POLICY.maxAmountAtomic} atomic, networks=${DEFAULT_POLICY.allowedNetworks}, pinned payTo=${DEFAULT_POLICY.allowedPayTo}`);
  if (!decision.ok) {
    log('policy', `REJECTED: ${decision.reasons.join('; ')}`);
    process.exit(1);
  }
  log('policy', 'APPROVED: live terms inside hard caps');

  if (!pay) {
    const proof = {
      mode: 'probe-only', signed: false, spentUsdc: '0',
      checkedAt: new Date().toISOString(), url, goal: goalName,
      terms: decision.requirement, policyDecision: 'approved',
      nextStep: 'fund payer wallet with >=0.001 Base USDC, set PRIVATE_KEY + CONFIRM_PAY, run --pay',
    };
    writeFileSync(new URL('../proof-probe.json', import.meta.url), JSON.stringify(proof, null, 2) + '\n');
    log('done', 'probe-only: nothing signed, nothing spent. Wrote proof-probe.json');
    return;
  }

  // ---- paid path: every gate must pass, in order ----
  const privateKey = process.env.PRIVATE_KEY;
  if (!privateKey) { console.error('REFUSED: PRIVATE_KEY env not set'); process.exit(1); }
  if (process.env.CONFIRM_PAY !== 'exact-amount') {
    console.error('REFUSED: set CONFIRM_PAY=exact-amount to authorize this one exact payment');
    process.exit(1);
  }
  const payer = privateKeyToAddress(privateKey);
  const balance = await usdcBalance(payer);
  log('wallet', `payer=${payer} Base USDC balance=${balance} atomic`);
  if (balance < BigInt(decision.requirement.amount)) {
    console.error(`REFUSED: balance ${balance} < required ${decision.requirement.amount} atomic USDC`);
    process.exit(1);
  }
  log('pay', `signing EIP-3009 authorization for exactly ${decision.requirement.amount} atomic USDC to ${decision.requirement.payTo}`);
  const result = await payAndCall({
    url, body: goal.body, privateKey,
    requirement: decision.requirement, resource: paymentRequired.resource,
  });
  log('pay', `HTTP ${result.status} settlement=${JSON.stringify(result.settlement)}`);
  if (result.status !== 200 || !result.settlement?.transaction) {
    console.error('Paid call did not settle as expected; see settlement above. No retry (nonce is single-use).');
    process.exit(1);
  }
  const txHash = result.settlement.transaction;
  const verification = await verifySettlement(txHash, {
    from: payer, to: decision.requirement.payTo, value: decision.requirement.amount,
  });
  log('verify', JSON.stringify(verification));
  const summary = summarizeChains(result.data);
  const proof = {
    mode: 'paid', signed: true, spentUsdc: atomicToUsdc(decision.requirement.amount),
    checkedAt: new Date().toISOString(), url, goal: goalName, payer,
    terms: decision.requirement, settlement: result.settlement, verification, summary,
  };
  writeFileSync(new URL('../proof.json', import.meta.url), JSON.stringify(proof, null, 2) + '\n');
  writeFileSync(new URL('../brief.md', import.meta.url),
    `# RouteScout brief (${goalName})\n\n- Paid via vAPI Call x402: ${proof.spentUsdc} USDC on Base\n- Settlement tx: ${txHash}\n- BaseScan: ${verification.basescan}\n- Transfer verified on-chain: ${verification.transferVerified}\n- LI.FI summary: ${JSON.stringify(summary)}\n`);
  log('done', `wrote proof.json + brief.md; tx ${txHash}`);
}

main().catch((err) => { console.error('FATAL', err.message); process.exit(1); });
