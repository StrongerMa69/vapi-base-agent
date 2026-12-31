// Independent on-chain verification of the settlement tx via public Base RPC.
// Checks receipt success + a USDC Transfer log matching payer/recipient/amount.
import { keccak256Hex } from './keccak.mjs';
import { BASE_USDC } from './policy.mjs';

export const TRANSFER_TOPIC = keccak256Hex('Transfer(address,address,uint256)');
export const DEFAULT_RPC = 'https://mainnet.base.org';

const topicAddress = (addr) => '0x' + '0'.repeat(24) + addr.replace(/^0x/, '').toLowerCase();

export function findUsdcTransfer(receipt, { from, to, value, token = BASE_USDC }) {
  if (!receipt || receipt.status !== '0x1') return null;
  for (const log of receipt.logs || []) {
    if (log.address.toLowerCase() !== token.toLowerCase()) continue;
    if (log.topics?.[0]?.toLowerCase() !== TRANSFER_TOPIC) continue;
    if (log.topics[1]?.toLowerCase() !== topicAddress(from)) continue;
    if (log.topics[2]?.toLowerCase() !== topicAddress(to)) continue;
    if (BigInt(log.data) !== BigInt(value)) continue;
    return log;
  }
  return null;
}

export async function verifySettlement(txHash, expected, { rpcUrl = DEFAULT_RPC, fetchFn = fetch, retries = 15, delayMs = 2000 } = {}) {
  for (let attempt = 0; attempt < retries; attempt++) {
    const res = await fetchFn(rpcUrl, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getTransactionReceipt', params: [txHash] }),
    });
    const { result } = await res.json();
    if (result) {
      const log = findUsdcTransfer(result, expected);
      return {
        txHash, mined: true, success: result.status === '0x1',
        blockNumber: parseInt(result.blockNumber, 16),
        transferVerified: Boolean(log),
        basescan: `https://basescan.org/tx/${txHash}`,
      };
    }
    if (attempt < retries - 1) await new Promise((r) => setTimeout(r, delayMs));
  }
  return { txHash, mined: false, success: false, transferVerified: false, basescan: `https://basescan.org/tx/${txHash}` };
}

export async function usdcBalance(address, { rpcUrl = DEFAULT_RPC, fetchFn = fetch } = {}) {
  const data = '0x70a08231' + '0'.repeat(24) + address.replace(/^0x/, '').toLowerCase();
  const res = await fetchFn(rpcUrl, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: BASE_USDC, data }, 'latest'] }),
  });
  const { result } = await res.json();
  return BigInt(result || '0x0');
}
