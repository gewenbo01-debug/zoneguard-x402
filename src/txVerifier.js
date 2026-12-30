import crypto from "node:crypto";
import { EVM_PAYMENT_CHAINS, PAY_TO_ADDRESS, PRICING, ZONEGUARD_SIGNING_SECRET } from "./config.js";
import { KIT_FILES } from "./kitFiles.js";

const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function buildZipBuffer(files = KIT_FILES, rootDir = "zoneguard-dns-kit/") {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(`${rootDir}${file.name}`, "utf8");
    const dataBuf = Buffer.from(file.content, "utf8");
    const crc = crc32(dataBuf);

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0x5421, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(dataBuf.length, 18);
    local.writeUInt32LE(dataBuf.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    nameBuf.copy(local, 30);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0x5421, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(dataBuf.length, 20);
    central.writeUInt32LE(dataBuf.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);

    localParts.push(local, dataBuf);
    centralParts.push(central);
    offset += local.length + dataBuf.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

export function buildSampleZipBuffer() {
  return buildZipBuffer(KIT_FILES.slice(0, 2), "zoneguard-sample-kit/");
}

export function getKitManifest() {
  return {
    kitId: "zoneguard-dns-kit-v1.0",
    priceUsd: PRICING.kitUsd,
    filesCount: KIT_FILES.length,
    files: KIT_FILES.map((f) => ({ name: f.name, bytes: Buffer.byteLength(f.content, "utf8") })),
  };
}

export function signKitToken({ txHash, chain, symbol, amountUsd, ttlSec = 86400 * 30 }) {
  const payload = {
    txHash: String(txHash).toLowerCase(),
    chain,
    symbol,
    amountUsd,
    exp: Math.floor(Date.now() / 1000) + ttlSec,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", ZONEGUARD_SIGNING_SECRET).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyKitToken(token) {
  if (!token || typeof token !== "string" || !token.includes(".")) {
    return { valid: false, reason: "Malformed token" };
  }
  const [encoded, sig] = token.split(".");
  const expected = crypto.createHmac("sha256", ZONEGUARD_SIGNING_SECRET).update(encoded).digest("base64url");
  if (sig !== expected) return { valid: false, reason: "Invalid token signature" };
  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) {
      return { valid: false, reason: "Token expired" };
    }
    return { valid: true, payload };
  } catch {
    return { valid: false, reason: "Corrupt token payload" };
  }
}

export function evaluateTransferReceipt({ receipt, chainKey, minUsd = PRICING.kitUsd }) {
  const chain = EVM_PAYMENT_CHAINS[chainKey];
  if (!chain) return { ok: false, error: `Unsupported chain: ${chainKey}` };
  if (!receipt || receipt.status !== "0x1") {
    return { ok: false, error: "Transaction not confirmed or reverted on-chain" };
  }

  const expectedRecipientTopic = "0x" + "0".repeat(24) + PAY_TO_ADDRESS.slice(2).toLowerCase();
  const minRaw = BigInt(Math.round(minUsd * 10 ** chain.decimals));

  for (const log of receipt.logs || []) {
    const logAddr = String(log.address || "").toLowerCase();
    const matchedEntry = Object.entries(chain.tokens).find(([, addr]) => addr.toLowerCase() === logAddr);
    if (!matchedEntry) continue;
    const [symbol] = matchedEntry;
    const topics = log.topics || [];
    if (String(topics[0] || "").toLowerCase() !== TRANSFER_TOPIC) continue;
    if (String(topics[2] || "").toLowerCase() !== expectedRecipientTopic) continue;
    const rawAmount = BigInt(log.data || "0x0");
    if (rawAmount >= minRaw) {
      return {
        ok: true,
        chain: chainKey,
        symbol,
        amountUsd: Number(rawAmount) / 10 ** chain.decimals,
        txHash: receipt.transactionHash,
      };
    }
  }
  return {
    ok: false,
    error: `No >= $${minUsd} USDC/USDT transfer to ${PAY_TO_ADDRESS} found on ${chain.name}`,
  };
}

export async function verifyOnChainStablecoinOrder({ chain = "base", txHash, minUsd = PRICING.kitUsd }) {
  const chainCfg = EVM_PAYMENT_CHAINS[chain];
  if (!chainCfg) return { ok: false, error: `Unsupported chain: ${chain}` };
  if (!/^0x[0-9a-fA-F]{64}$/.test(String(txHash || ""))) {
    return { ok: false, error: "txHash must be a 0x-prefixed 64-hex transaction hash" };
  }

  try {
    const rpcRes = await fetch(chainCfg.rpc, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "eth_getTransactionReceipt",
        params: [txHash],
      }),
    });
    const rpcJson = await rpcRes.json();
    if (!rpcJson?.result) {
      return { ok: false, error: `Receipt not found on ${chainCfg.name} yet` };
    }
    const check = evaluateTransferReceipt({ receipt: rpcJson.result, chainKey: chain, minUsd });
    if (!check.ok) return check;
    const token = signKitToken({
      txHash,
      chain,
      symbol: check.symbol,
      amountUsd: check.amountUsd,
    });
    return {
      ...check,
      token,
      downloadUrl: `/api/download?token=${encodeURIComponent(token)}`,
      explorerUrl: `${chainCfg.explorer}${txHash}`,
    };
  } catch (err) {
    return { ok: false, error: `RPC verification failed: ${err.message}` };
  }
}
