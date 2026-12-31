# Demo video script — 60–90 s, UNEDITED (final recording after funded --pay)

Rules: one continuous take, no cuts. Record terminal full-screen, run
`demo/demo.sh`. Target 75 s. The preview render in `video/` is a rehearsal
only (probe mode, clearly labelled PENDING TX) — it is NOT the submission
video, because the bounty requires the agent running end-to-end with the
real paid call.

| Time | On screen | Say / show |
|---|---|---|
| 0–8 s | Title + repo tree | "RouteScout: autonomous Base agent buying LI.FI route intelligence via vAPI Call x402, under a hard spending policy. Zero dependencies." |
| 8–20 s | `node --test test/agent.test.mjs` → 7/7 | "Crypto, policy tamper cases and payload recovery are test-covered." |
| 20–38 s | `node src/agent.mjs --probe` live | "Unpaid probe first: live 402 terms — exact, Base, 0.001 USDC, pinned recipient. Policy approves inside caps; nothing signed yet." |
| 38–62 s | `node src/agent.mjs --pay` | "One exact EIP-3009 authorization, 120-second validity, single-use nonce. Facilitator settles on Base; HTTP 200 with settlement tx." |
| 62–80 s | `cat proof.json` + BaseScan tx | "Independent RPC verification: receipt success, exact USDC transfer log. Brief written for the next agent decision." |
| 80–90 s | README reproduce section | "Reproduce in under 10 minutes: clone, test, probe, pay. MIT licensed." |

Pre-flight for the real take:
1. Payer wallet funded ≥ 0.01 USDC on Base (buffer for one retry).
2. `PRIVATE_KEY` + `CONFIRM_PAY=exact-amount` exported, key never on screen.
3. Fresh probe first to confirm payTo/amount unchanged; if changed, STOP.
4. Record, upload unlisted/public, paste link into SUBMISSION.md + task form.
