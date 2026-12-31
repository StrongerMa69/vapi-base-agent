# RouteScout — Live Base AI Agent via vAPI Call (x402)

An autonomous agent that buys **LI.FI cross-chain route intelligence** through
**vAPI Call** over **x402** (exact scheme, EIP-3009, Base USDC), guarded by a
hard spending policy, and independently verifies settlement on Base.

Built for the vAPI bounty *"Ship a Live Base AI Agent Using vAPI Call (x402)
or Staked Router Compute"* (14 × $50 USDC, deadline 7 Jan 2027 23:59 UTC).

**Zero dependencies.** Node ≥ 18 only — no `npm install`. Keccak-256,
secp256k1 (RFC 6979 deterministic signing), EIP-712 and the x402 v2 client
are implemented in `src/` (~450 lines) and covered by tests.

## Why this is useful for autonomous agents

Agents that bridge/swap need fresh route data, but handing an agent an
unbounded wallet is how funds get drained by a tampered price quote.
RouteScout shows the safe pattern:

1. **Probe unpaid first.** The live `402` challenge is authoritative for
   price/recipient — listing pages go stale.
2. **Policy before signature.** Amount cap (0.002 USDC), Base-only network,
   native-USDC-only asset, pinned `payTo`, pinned host, EIP-712 domain check.
   Any tampering → refusal, nothing signed. (This already fired once in
   development when a recipient address was mis-pinned.)
3. **Exact authorization.** EIP-3009 `transferWithAuthorization` fixes
   recipient, exact amount, 120 s validity and a single-use nonce. The
   facilitator submits on-chain and pays gas; the payer needs USDC only.
4. **Verify independently.** Settlement tx is re-checked via public Base RPC:
   receipt success + exact USDC `Transfer` log (from/to/value).
5. **Act on the data.** The paid LI.FI response is summarized into
   `brief.md` (bridgeable chains / tools / connections) for the next agent
   decision, with `proof.json` as the auditable record.

## Reproduce in under 10 minutes

```bash
git clone <this-repo> && cd routescout-vapi-base-agent   # ~30 s
node --test test/agent.test.mjs                          # 7 tests, ~1 s
node src/agent.mjs --probe                               # FREE live 402 probe
```

Expected probe output (live, 31 Dec 2026):

```
[goal] chains: which chains LI.FI can bridge between
[probe] POST https://api.vapinetwork.ai/shim/lifi/chains (unpaid)
[probe] HTTP 402
[terms] scheme=exact network=eip155:8453 amount=1000 atomic (0.001 USDC) asset=0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913 payTo=0x29A57013BbF3fDBE2cCD6D3612FD45fd7ef27984 timeout=120s
[policy] APPROVED: live terms inside hard caps
[done] probe-only: nothing signed, nothing spent. Wrote proof-probe.json
```

### Paid end-to-end run (0.001 USDC)

```bash
cp .env.example .env        # fill PRIVATE_KEY (Base wallet with ≥0.001 USDC)
export $(cat .env | xargs)  # CONFIRM_PAY=exact-amount authorizes ONE payment
node src/agent.mjs --pay    # sign -> settle -> verify -> proof.json + brief.md
node src/agent.mjs --goal tools        # other LI.FI goals: chains|tools|connections
```

The agent refuses to pay if `PRIVATE_KEY`/`CONFIRM_PAY` are missing, the
balance is short, or the live terms fall outside `src/policy.mjs`.

## Layout

| File | Role |
|---|---|
| `src/agent.mjs` | CLI: goal selection, probe/pay gates, brief + proof output |
| `src/policy.mjs` | Hard spending caps / allowlists (the safety core) |
| `src/x402.mjs` | x402 v2 probe, EIP-712 digest, `PAYMENT-SIGNATURE` retry |
| `src/verify.mjs` | Base RPC settlement + USDC transfer verification |
| `src/keccak.mjs`, `src/secp256k1.mjs` | Zero-dep crypto primitives |
| `test/agent.test.mjs` | Known vectors, policy tamper cases, payload recovery |

## Proof

- `proof-probe.json` — live unpaid terms + policy decision (free, committed).
- `proof.json` — after `--pay`: settlement tx hash, BaseScan link, on-chain
  transfer verification, LI.FI summary. **Status: pending the one funded
  mainnet call (0.001 USDC) — see SUBMISSION.md.** No mocked responses are
  used anywhere; the probe and tests run against live terms / known vectors.

## License

MIT — see `LICENSE`.
