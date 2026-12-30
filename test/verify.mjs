import assert from "node:assert/strict";
import http from "node:http";
import { spawnSync } from "node:child_process";
import {
  SAMPLE_DANGLING_ZONE,
  SAMPLE_HARDENED_ZONE,
  analyzeCtRecords,
  assertSafePublicDomain,
  auditZoneText,
  calculateZoneTco,
  hardenZoneDns,
  probeLiveDomain,
} from "../src/zoneEngine.js";
import { buildZipBuffer, evaluateTransferReceipt, signKitToken, verifyKitToken } from "../src/txVerifier.js";
import { routeRequest } from "../src/router.js";
import { EVM_PAYMENT_CHAINS, PAY_TO_ADDRESS, ZONEGUARD_GUIDES } from "../src/config.js";

// 1. Engine & SSRF checks
assert.equal(assertSafePublicDomain("127.0.0.1").ok, false);
assert.equal(assertSafePublicDomain("169.254.169.254").ok, false);
assert.equal(assertSafePublicDomain("internal.local").ok, false);
assert.equal(assertSafePublicDomain("https://app.example.com/path").domain, "app.example.com");

const badAudit = auditZoneText({ zoneText: SAMPLE_DANGLING_ZONE });
assert.equal(badAudit.verdict, "BLOCK");
assert.ok(badAudit.findings.some((f) => f.ruleId === "ZG-01"));
assert.ok(badAudit.findings.some((f) => f.ruleId === "ZG-02"));
assert.ok(badAudit.findings.some((f) => f.ruleId === "ZG-03"));
assert.ok(badAudit.findings.some((f) => f.ruleId === "ZG-09"));

const cleanAudit = auditZoneText({ zoneText: SAMPLE_HARDENED_ZONE });
assert.equal(cleanAudit.verdict, "PASS");
assert.ok(cleanAudit.securityScore >= 85);

// 2. Live DNS takeover probe with mocked DNS + HTTP fingerprint
const mockDns = {
  resolveCname: async () => ["unclaimed-docs.github.io"],
  resolve4: async () => [],
  resolveNs: async () => ["ns1.example.com", "ns2.example.com"],
  resolveMx: async () => [],
  resolveTxt: async () => [],
  resolveCaa: async () => [],
};
const mockFetch = async () => new Response("There isn't a GitHub Pages site here.", { status: 404 });
const liveTakeover = await probeLiveDomain("docs.example.com", { dnsApi: mockDns, fetchFn: mockFetch });
assert.equal(liveTakeover.ok, true);
assert.equal(liveTakeover.verdict, "BLOCK");
assert.ok(liveTakeover.findings.some((f) => f.ruleId === "ZG-01"));

// 3. CT record analyzer + Hardener + TCO
const ctOut = analyzeCtRecords("acme-saas.example", [
  { common_name: "*.acme-saas.example", name_value: "*.acme-saas.example\nstaging-api.acme-saas.example", issuer_name: "O=Let's Encrypt" },
]);
assert.equal(ctOut.wildcardCount, 1);
assert.equal(ctOut.exposedStagingCount, 1);

const hardened = hardenZoneDns({ domain: "acme-saas.example" });
assert.ok(hardened.hardenedRecords.includes("p=reject"));
assert.ok(hardened.githubActionYaml.includes("zoneguard-x402"));

const tco = calculateZoneTco({ domainsCount: 10, monthlyEasmSaasUsd: 199 });
assert.ok(tco.netFirstYearSavingsUsd > 2000);

// 4. ZIP builder + TX verifier + Token check
const zipBuf = buildZipBuffer();
assert.equal(zipBuf.readUInt32LE(0), 0x04034b50);
const token = signKitToken({ txHash: "0x" + "a".repeat(64), chain: "base", symbol: "USDC", amountUsd: 19 });
assert.equal(verifyKitToken(token).valid, true);
const fakeReceipt = {
  status: "0x1",
  transactionHash: "0x" + "b".repeat(64),
  logs: [
    {
      address: EVM_PAYMENT_CHAINS.base.tokens.USDC,
      topics: [
        "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",
        "0x" + "0".repeat(64),
        "0x" + "0".repeat(24) + PAY_TO_ADDRESS.slice(2).toLowerCase(),
      ],
      data: "0x" + (19_000_000n).toString(16).padStart(64, "0"),
    },
  ],
};
assert.equal(evaluateTransferReceipt({ receipt: fakeReceipt, chainKey: "base", minUsd: 19 }).ok, true);

// 5. HTTP Server integration tests
const server = http.createServer((req, res) => routeRequest(req, res));
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address();
const base = `http://127.0.0.1:${port}`;

try {
  const getPaths = [
    "/",
    "/icon.svg",
    "/robots.txt",
    "/sitemap.xml",
    "/llms.txt",
    "/openapi.json",
    "/.well-known/x402.json",
    "/.well-known/mcp.json",
    "/api/health",
    "/api/sample/probe",
    "/api/sample/ct",
    "/api/sample/tco",
    "/api/sample/fixtures",
    "/api/sample-kit",
    "/report",
    "/badge.svg",
    ...ZONEGUARD_GUIDES.map((g) => `/guides/${g.slug}`),
  ];
  for (const p of getPaths) {
    const r = await fetch(`${base}${p}`);
    assert.equal(r.status, 200, `GET ${p} must return 200`);
  }

  for (const p of ["/api/zone/probe", "/api/zone/ct", "/api/zone/harden"]) {
    const r = await fetch(`${base}${p}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sample: true }),
    });
    assert.equal(r.status, 402, `POST ${p} without payment must return 402`);
    assert.ok(r.headers.get("payment-required"), `POST ${p} must include PAYMENT-REQUIRED`);
  }
  const fixRes = await fetch(`${base}/api/zone/fixtures`);
  assert.equal(fixRes.status, 402);

  // MCP initialize + tools/list + sample call
  const initRes = await fetch(`${base}/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2026-07-28" } }),
  });
  const initJson = await initRes.json();
  assert.equal(initJson.result.protocolVersion, "2026-07-28");

  const listRes = await fetch(`${base}/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }),
  });
  const listJson = await listRes.json();
  assert.equal(listJson.result.tools.length, 5);
  assert.ok(listJson.result.tools.every((t) => t.annotations?.readOnlyHint === true));
} finally {
  server.close();
}

// 6. CLI smoke test
const cliOut = spawnSync("node", ["bin/cli.mjs", "--probe", "--sample"], { encoding: "utf8" });
assert.equal(cliOut.status, 1, "BLOCK verdict exits 1");
assert.ok(cliOut.stdout.includes("ZG-01"));

console.log("ZoneGuard x402 verification passed all checks!");
