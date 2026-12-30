#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { handleMcpRequest } from "../src/mcp.js";
import {
  auditCtSubdomains,
  auditZoneText,
  calculateZoneTco,
  generateZoneFixtures,
  getSampleProbe,
  hardenZoneDns,
  probeLiveDomain,
} from "../src/zoneEngine.js";

const args = process.argv.slice(2);

function getArg(flag, fallback = null) {
  const idx = args.indexOf(flag);
  if (idx !== -1 && args[idx + 1] && !args[idx + 1].startsWith("--")) return args[idx + 1];
  return fallback;
}

if (args.includes("--stdio")) {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on("line", async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const rpc = JSON.parse(trimmed);
      const reply = await handleMcpRequest(rpc);
      if (reply !== null) process.stdout.write(`${JSON.stringify(reply)}\n`);
    } catch (err) {
      process.stdout.write(
        `${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: err.message } })}\n`
      );
    }
  });
} else if (args.includes("--scan-dir")) {
  const rootDir = path.resolve(getArg("--scan-dir", "."));
  const files = [];
  function walk(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (["node_modules", ".git", ".next", "dist", "build"].includes(ent.name)) continue;
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(p);
      else if (/\.(?:tf|zone|dns|hcl)$/.test(ent.name)) files.push(p);
    }
  }
  if (fs.existsSync(rootDir)) walk(rootDir);
  const combined = files.slice(0, 50).map((f) => fs.readFileSync(f, "utf8")).join("\n");
  const out = combined.trim()
    ? auditZoneText({ zoneText: combined, environment: "ci-scan-dir" })
    : { ok: true, verdict: "PASS", securityScore: 100, findingsCount: 0, findings: [] };
  console.log(JSON.stringify({ scannedFiles: files.length, ...out }, null, 2));
  if (out.verdict === "BLOCK") process.exitCode = 1;
} else if (args.includes("--probe")) {
  const target = getArg("--probe");
  if (args.includes("--sample") || !target) {
    const out = getSampleProbe("dangling_cname_takeover_zone");
    console.log(JSON.stringify(out, null, 2));
    if (out.verdict === "BLOCK") process.exitCode = 1;
  } else if (fs.existsSync(target)) {
    const out = auditZoneText({ zoneText: fs.readFileSync(target, "utf8") });
    console.log(JSON.stringify(out, null, 2));
    if (out.verdict === "BLOCK") process.exitCode = 1;
  } else {
    const out = await probeLiveDomain(target);
    console.log(JSON.stringify(out, null, 2));
    if (out.verdict === "BLOCK") process.exitCode = 1;
  }
} else if (args.includes("--ct")) {
  const target = getArg("--ct");
  const out = args.includes("--sample") || !target
    ? getSampleProbe("ct_wildcard_staging_sprawl")
    : await auditCtSubdomains(target);
  console.log(JSON.stringify(out, null, 2));
} else if (args.includes("--harden")) {
  const domain = getArg("--harden", "acme-saas.example");
  console.log(JSON.stringify(hardenZoneDns({ domain: domain === "--sample" ? "acme-saas.example" : domain }), null, 2));
} else if (args.includes("--tco")) {
  console.log(
    JSON.stringify(
      calculateZoneTco({
        domainsCount: Number(getArg("--domains", "10")),
        monthlyEasmSaasUsd: Number(getArg("--saas-usd", "199")),
      }),
      null,
      2
    )
  );
} else if (args.includes("--fixtures")) {
  console.log(JSON.stringify(generateZoneFixtures(), null, 2));
} else {
  console.log(`ZoneGuard x402 CLI (https://zoneguard.psyverse.fun)
Usage:
  zoneguard-x402 --stdio
  zoneguard-x402 --probe --sample
  zoneguard-x402 --probe example.com
  zoneguard-x402 --ct example.com
  zoneguard-x402 --scan-dir .
  zoneguard-x402 --harden example.com
  zoneguard-x402 --tco --domains 10 --saas-usd 199
`);
}
