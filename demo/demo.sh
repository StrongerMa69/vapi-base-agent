#!/usr/bin/env bash
# One-take demo driver. Default = probe (free). DEMO_PAY=1 adds the paid call.
set -u
cd "$(dirname "$0")/.."
echo "=== RouteScout — vAPI Call x402 Base agent (zero dependencies) ==="
ls src test
sleep 2
echo; echo "$ node --test test/agent.test.mjs"
node --test test/agent.test.mjs 2>&1 | tail -12
sleep 2
echo; echo "$ node src/agent.mjs --probe   # FREE live 402 + policy"
node src/agent.mjs --probe
sleep 2
if [ "${DEMO_PAY:-0}" = "1" ]; then
  echo; echo "$ node src/agent.mjs --pay   # 0.001 USDC exact, Base mainnet"
  node src/agent.mjs --pay
  echo; echo "$ cat proof.json"
  cat proof.json
else
  echo; echo "FINAL STEP PENDING: funded --pay (0.001 USDC) — see SUBMISSION.md"
fi
