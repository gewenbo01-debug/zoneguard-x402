import { CANONICAL_URL, PRICING, SERVICE_ID, SERVICE_NAME, SERVICE_VERSION } from "./config.js";
import {
  auditCtSubdomains,
  auditZoneText,
  calculateZoneTco,
  getSampleProbe,
  hardenZoneDns,
  probeLiveDomain,
  validateZoneInput,
} from "./zoneEngine.js";
import { buildPaymentRequiredBody, extractPaymentHeader, verifyAndSettleX402 } from "./x402.js";

const TOOL_LIST = [
  {
    name: "probe_domain_takeover",
    description:
      "Probe a live public domain or offline Terraform/BIND zonefile across 14 cloud providers (GitHub Pages, S3, Heroku, Vercel, Netlify, Fly.io, Surge) for dangling CNAME subdomain takeovers, SPF/DMARC, CAA & RFC1918 IP leaks (or pass sample=true).",
    annotations: {
      title: "Live DNS Dangling CNAME Takeover & Zone Probe",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        domain: { type: "string", description: "Public hostname to probe live via DNS/HTTP (e.g. app.example.com)" },
        zoneText: { type: "string", maxLength: 262144, description: "Optional BIND zonefile or Terraform DNS HCL text for offline lint" },
        environment: { type: "string", description: "Environment label (production, staging)" },
        sample: { type: "boolean", description: "Return calibrated dangling CNAME + DMARC p=none sample" },
      },
    },
  },
  {
    name: "audit_ct_subdomains",
    description:
      "Query live crt.sh Certificate Transparency logs for a public domain to enumerate subdomains, wildcard cert sprawl (*.domain), exposed staging/admin hosts, and issuing CAs (or pass sample=true).",
    annotations: {
      title: "Certificate Transparency (crt.sh) Subdomain Audit",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        domain: { type: "string", description: "Apex public domain (e.g. example.com)" },
        sample: { type: "boolean", description: "Return calibrated CT wildcard & staging sprawl sample" },
      },
    },
  },
  {
    name: "generate_zone_hardening",
    description:
      "Synthesize hardened DNS CAA, strict SPF (-all), DMARC (p=reject), MTA-STS records, and a GitHub Actions daily subdomain takeover watchdog YAML.",
    annotations: {
      title: "DNS CAA/SPF/DMARC Hardening & CI Watchdog",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        domain: { type: "string", description: "Target domain name" },
        zoneText: { type: "string", maxLength: 262144, description: "Optional BIND/Terraform snippet to score before hardening" },
        ca: { type: "string", description: "Allowed CA domain for CAA record (default letsencrypt.org)" },
        securityEmail: { type: "string", description: "Security contact email for CAA iodef & DMARC rua" },
      },
    },
  },
  {
    name: "calculate_zone_tco",
    description:
      "Calculate annual UpGuard / Detectify / Intruder EASM ($99-$399/mo) and subdomain takeover incident savings vs $0/mo self-hosted ZoneGuard.",
    annotations: {
      title: "DNS Attack Surface TCO Calculator",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        domainsCount: { type: "number", minimum: 1, description: "Number of apex domains monitored" },
        monthlyEasmSaasUsd: { type: "number", minimum: 0, description: "Monthly EASM SaaS fee" },
        deploymentsPerMonth: { type: "number", minimum: 1, description: "DNS/infrastructure deployments per month" },
        takeoverIncidentCostUsd: { type: "number", minimum: 0, description: "Estimated subdomain takeover cost" },
      },
    },
  },
  {
    name: "get_zoneguard_health",
    description: "Check ZoneGuard x402 service health, Base USDC treasury address & DNS takeover readiness.",
    annotations: {
      title: "ZoneGuard Service Health",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {},
    },
  },
];

export const MCP_TOOLS = TOOL_LIST;

function jsonRpcResult(id, result) {
  return { jsonrpc: "2.0", id: id ?? null, result };
}

function jsonRpcError(id, code, message) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

async function runWithOptionalX402({ headers, baseUrl, pathname, amountAtomic, description, runner }) {
  const paymentPayload = extractPaymentHeader(headers);
  if (paymentPayload) {
    const resourceUrl = `${baseUrl}${pathname}`;
    const settled = await verifyAndSettleX402({ paymentPayload, amountAtomic, resourceUrl, description });
    if (!settled.ok) {
      return {
        isError: true,
        content: [{ type: "text", text: JSON.stringify(buildPaymentRequiredBody({ amountAtomic, resourceUrl, description })) }],
      };
    }
  }
  const output = await runner();
  return {
    content: [{ type: "text", text: JSON.stringify(output, null, 2) }],
  };
}

const SUPPORTED_PROTOCOL_VERSIONS = ["2026-07-28", "2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const SERVER_INSTRUCTIONS =
  "Use get_zoneguard_health, probe_domain_takeover, audit_ct_subdomains, generate_zone_hardening, and calculate_zone_tco to detect live dangling CNAME subdomain takeovers, Certificate Transparency (crt.sh) wildcard/staging leaks, and SPF/DMARC/CAA risks. Sample queries run free; paid x402 headers settle via Base USDC.";

export async function handleMcpRequest(rpc, { baseUrl = CANONICAL_URL, headers = {} } = {}) {
  if (!rpc || typeof rpc !== "object") {
    return jsonRpcError(null, -32600, "Invalid JSON-RPC request");
  }

  const { id, method, params } = rpc;

  if (method === "notifications/initialized" || method === "notifications/cancelled") {
    return null;
  }

  if (method === "initialize") {
    const requested = typeof params?.protocolVersion === "string" ? params.protocolVersion.trim() : "";
    const negotiated = SUPPORTED_PROTOCOL_VERSIONS.includes(requested) ? requested : SUPPORTED_PROTOCOL_VERSIONS[0];
    return jsonRpcResult(id, {
      protocolVersion: negotiated,
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: SERVICE_ID, title: SERVICE_NAME, version: SERVICE_VERSION },
      instructions: SERVER_INSTRUCTIONS,
    });
  }

  if (method === "ping") {
    return jsonRpcResult(id, {});
  }

  if (method === "tools/list") {
    return jsonRpcResult(id, { tools: TOOL_LIST });
  }

  if (method === "tools/call") {
    const name = params?.name;
    const args = params?.arguments || {};

    if (name === "get_zoneguard_health") {
      return jsonRpcResult(id, {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              ok: true,
              service: SERVICE_NAME,
              version: SERVICE_VERSION,
              canonicalUrl: baseUrl,
              tools: TOOL_LIST.map((t) => t.name),
            }),
          },
        ],
      });
    }

    if (name === "probe_domain_takeover") {
      const result = await runWithOptionalX402({
        headers,
        baseUrl,
        pathname: "/api/zone/probe",
        amountAtomic: PRICING.probeAtomic,
        description: "Live DNS Dangling CNAME Subdomain Takeover & Zone Audit ($0.01 Base USDC)",
        runner: async () => {
          if (args.sample || (!args.domain && !args.zoneText)) return getSampleProbe("dangling_cname_takeover_zone");
          const check = validateZoneInput(args);
          if (!check.ok) return { ok: false, error: check.error };
          if (args.domain) return probeLiveDomain(args.domain);
          return auditZoneText(args);
        },
      });
      return jsonRpcResult(id, result);
    }

    if (name === "audit_ct_subdomains") {
      const result = await runWithOptionalX402({
        headers,
        baseUrl,
        pathname: "/api/zone/ct",
        amountAtomic: PRICING.ctAtomic,
        description: "Live Certificate Transparency (crt.sh) Subdomain Audit ($0.015 Base USDC)",
        runner: async () => {
          if (args.sample || !args.domain) return getSampleProbe("ct_wildcard_staging_sprawl");
          return auditCtSubdomains(args.domain);
        },
      });
      return jsonRpcResult(id, result);
    }

    if (name === "generate_zone_hardening") {
      const result = await runWithOptionalX402({
        headers,
        baseUrl,
        pathname: "/api/zone/harden",
        amountAtomic: PRICING.hardenAtomic,
        description: "DNS CAA/SPF/DMARC Hardening & Watchdog Generator ($0.01 Base USDC)",
        runner: async () => hardenZoneDns(args),
      });
      return jsonRpcResult(id, result);
    }

    if (name === "calculate_zone_tco") {
      return jsonRpcResult(id, {
        content: [{ type: "text", text: JSON.stringify(calculateZoneTco(args), null, 2) }],
      });
    }

    return jsonRpcError(id, -32601, `Unknown tool: ${name}`);
  }

  return jsonRpcError(id, -32601, `Method not found: ${method}`);
}
