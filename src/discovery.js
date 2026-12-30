import {
  BASE_USDC_ADDRESS,
  CANONICAL_URL,
  GITHUB_REPO_URL,
  HUB_URL,
  PAYMENT_PORTAL,
  PAY_TO_ADDRESS,
  PRICING,
  SERVICE_ID,
  SERVICE_NAME,
  SERVICE_VERSION,
  ZONEGUARD_GUIDES,
} from "./config.js";
import {
  calculateZoneTco,
  generateZoneFixtures,
  getSampleProbe,
  hardenZoneDns,
} from "./zoneEngine.js";

function buildAccept(amountAtomic, description, resourceUrl) {
  return [
    {
      scheme: "exact",
      network: "eip155:8453",
      amount: String(amountAtomic),
      asset: BASE_USDC_ADDRESS,
      payTo: PAY_TO_ADDRESS,
      maxTimeoutSeconds: 120,
      extra: {
        name: "USD Coin",
        version: "2",
        resource: resourceUrl,
        description,
      },
    },
  ];
}

export function buildX402Catalog(baseUrl = CANONICAL_URL) {
  const endpoints = [
    {
      method: "POST",
      url: `${baseUrl}/api/zone/probe`,
      pricing: "$0.01 USDC (Base)",
      description:
        "Live SSRF-guarded DNS dangling CNAME subdomain takeover probe (14 cloud providers) & zonefile audit ($0.01 Base USDC)",
      accepts: buildAccept(
        PRICING.probeAtomic,
        "Live DNS Dangling CNAME Subdomain Takeover & Zone Audit ($0.01 Base USDC)",
        `${baseUrl}/api/zone/probe`
      ),
    },
    {
      method: "POST",
      url: `${baseUrl}/api/zone/ct`,
      pricing: "$0.015 USDC (Base)",
      description:
        "Live Certificate Transparency (crt.sh) subdomain enumeration, wildcard sprawl & staging leak audit ($0.015 Base USDC)",
      accepts: buildAccept(
        PRICING.ctAtomic,
        "Live Certificate Transparency (crt.sh) Subdomain Audit ($0.015 Base USDC)",
        `${baseUrl}/api/zone/ct`
      ),
    },
    {
      method: "POST",
      url: `${baseUrl}/api/zone/harden`,
      pricing: "$0.01 USDC (Base)",
      description:
        "Generate hardened CAA, SPF -all, DMARC p=reject records & GitHub Actions takeover watchdog ($0.01 Base USDC)",
      accepts: buildAccept(
        PRICING.hardenAtomic,
        "DNS CAA/SPF/DMARC Hardening & Watchdog Generator ($0.01 Base USDC)",
        `${baseUrl}/api/zone/harden`
      ),
    },
    {
      method: "GET",
      url: `${baseUrl}/api/zone/fixtures`,
      pricing: "$0.005 USDC (Base)",
      description:
        "Calibrated dangling CNAME, Terraform DNS & CT log test fixtures ($0.005 Base USDC)",
      accepts: buildAccept(
        PRICING.fixturesAtomic,
        "Calibrated DNS Takeover & Zonefile Security Fixtures ($0.005 Base USDC)",
        `${baseUrl}/api/zone/fixtures`
      ),
    },
  ];

  return {
    version: "x402/2",
    x402Version: 2,
    service: `${SERVICE_NAME} — Live DNS Takeover Probe, crt.sh CT Monitor & Zonefile Firewall`,
    payTo: PAY_TO_ADDRESS,
    network: "eip155:8453",
    sampleUrl: `${baseUrl}/api/sample/probe`,
    resources: endpoints.map((e) => e.url),
    accepts: endpoints[0].accepts,
    endpoints,
    discovery: {
      mcp: `${baseUrl}/mcp`,
      mcpManifest: `${baseUrl}/.well-known/mcp.json`,
      openapi: `${baseUrl}/openapi.json`,
      llms: `${baseUrl}/llms.txt`,
    },
    hub: HUB_URL,
  };
}

export function buildMcpManifest(baseUrl = CANONICAL_URL) {
  return {
    name: SERVICE_ID,
    displayName: SERVICE_NAME,
    version: SERVICE_VERSION,
    description:
      "Live DNS dangling CNAME subdomain takeover probe, Certificate Transparency (crt.sh) audit & SPF/DMARC/CAA zonefile firewall via x402 ($0.01), MCP & CLI.",
    url: baseUrl,
    mcpEndpoint: `${baseUrl}/mcp`,
    transport: "streamable-http",
    authentication: "none (free sample & health; optional x402 Base USDC payment header)",
    tools: [
      "probe_domain_takeover",
      "audit_ct_subdomains",
      "generate_zone_hardening",
      "calculate_zone_tco",
      "get_zoneguard_health",
    ],
  };
}

export function buildOpenApiSpec(baseUrl = CANONICAL_URL) {
  const sampleProbe = getSampleProbe("dangling_cname_takeover_zone");
  const sampleCt = getSampleProbe("ct_wildcard_staging_sprawl");
  const sampleHarden = hardenZoneDns();
  const sampleFixtures = generateZoneFixtures();

  return {
    openapi: "3.1.0",
    info: {
      title: `${SERVICE_NAME} API`,
      version: SERVICE_VERSION,
      description:
        "Live SSRF-guarded DNS dangling CNAME takeover probe, crt.sh Certificate Transparency monitor & Terraform/BIND SPF/DMARC/CAA firewall via x402 Base USDC.",
      "x-guidance":
        "Use GET /api/sample/probe and GET /api/sample/ct for free calibrated previews. Paid routes POST /api/zone/probe ($0.01), POST /api/zone/ct ($0.015), POST /api/zone/harden ($0.01), and GET /api/zone/fixtures ($0.005) settle on Base USDC via x402.",
      contact: {
        name: "GeWenbo (gewenbo.eth)",
        url: PAYMENT_PORTAL,
      },
    },
    servers: [{ url: baseUrl }],
    paths: {
      "/api/health": {
        get: {
          summary: "Service health & pricing metadata",
          security: [],
          responses: { "200": { description: "Healthy service status" } },
        },
      },
      "/api/sample/probe": {
        get: {
          summary: "Free calibrated dangling CNAME & zonefile audit sample",
          security: [],
          responses: {
            "200": {
              description: "Sample audit JSON",
              content: { "application/json": { example: sampleProbe } },
            },
          },
        },
      },
      "/api/sample/ct": {
        get: {
          summary: "Free Certificate Transparency (crt.sh) audit sample",
          security: [],
          responses: {
            "200": {
              description: "Sample CT JSON",
              content: { "application/json": { example: sampleCt } },
            },
          },
        },
      },
      "/api/zone/probe": {
        post: {
          summary: "Live DNS dangling CNAME takeover & zonefile audit ($0.01 Base USDC)",
          "x-payment-info": { pricingMode: "exact", amountUsd: PRICING.probeUsd, network: "eip155:8453" },
          responses: {
            "200": { description: "Zone audit result", content: { "application/json": { example: sampleProbe } } },
            "402": { description: "x402 Payment Required" },
          },
        },
      },
      "/api/zone/ct": {
        post: {
          summary: "Live crt.sh Certificate Transparency subdomain audit ($0.015 Base USDC)",
          "x-payment-info": { pricingMode: "exact", amountUsd: PRICING.ctUsd, network: "eip155:8453" },
          responses: {
            "200": { description: "CT subdomain audit result", content: { "application/json": { example: sampleCt } } },
            "402": { description: "x402 Payment Required" },
          },
        },
      },
      "/api/zone/harden": {
        post: {
          summary: "Generate hardened CAA/SPF/DMARC records & CI watchdog ($0.01 Base USDC)",
          "x-payment-info": { pricingMode: "exact", amountUsd: PRICING.hardenUsd, network: "eip155:8453" },
          responses: {
            "200": { description: "Hardened DNS records & CI YAML", content: { "application/json": { example: sampleHarden } } },
            "402": { description: "x402 Payment Required" },
          },
        },
      },
      "/api/zone/fixtures": {
        get: {
          summary: "Calibrated DNS takeover & zonefile fixtures ($0.005 Base USDC)",
          "x-payment-info": { pricingMode: "exact", amountUsd: PRICING.fixturesUsd, network: "eip155:8453" },
          responses: {
            "200": { description: "Fixtures payload", content: { "application/json": { example: sampleFixtures } } },
            "402": { description: "x402 Payment Required" },
          },
        },
      },
      "/mcp": {
        post: {
          summary: "Streamable HTTP MCP JSON-RPC 2.0 endpoint",
          security: [],
          responses: { "200": { description: "JSON-RPC 2.0 response" } },
        },
      },
    },
    "x-psyverse": {
      hub: HUB_URL,
      github: GITHUB_REPO_URL,
      paymentPortal: PAYMENT_PORTAL,
      guides: ZONEGUARD_GUIDES.map((g) => `${baseUrl}/guides/${g.slug}`),
      sampleTco: calculateZoneTco(),
    },
  };
}

export function buildLlmsTxt(baseUrl = CANONICAL_URL) {
  return `# ${SERVICE_NAME}
> Live DNS dangling CNAME subdomain takeover probe (14 cloud providers), Certificate Transparency (crt.sh) subdomain monitor & SPF/DMARC/CAA zonefile firewall via x402 ($0.01 Base USDC), MCP & CLI.

## Endpoints
- Website: ${baseUrl}/
- Streamable HTTP MCP: ${baseUrl}/mcp (no auth required for initialize/tools/list/samples)
- x402 Catalog: ${baseUrl}/.well-known/x402.json
- OpenAPI 3.1: ${baseUrl}/openapi.json
- Free Sample Probe: ${baseUrl}/api/sample/probe
- Paid Live DNS & Zone Probe ($0.01 Base USDC): POST ${baseUrl}/api/zone/probe
- Paid Live crt.sh CT Subdomain Audit ($0.015 Base USDC): POST ${baseUrl}/api/zone/ct
- Paid DNS Hardening Generator ($0.01 Base USDC): POST ${baseUrl}/api/zone/harden
- Paid Calibrated Fixtures ($0.005 Base USDC): GET ${baseUrl}/api/zone/fixtures

## Local CLI / stdio MCP
\`\`\`bash
npx -y github:gewenbo01-debug/zoneguard-x402 --probe --sample
npx -y github:gewenbo01-debug/zoneguard-x402 --scan-dir .
npx -y github:gewenbo01-debug/zoneguard-x402 --stdio
\`\`\`

## Self-Host MIT Kit ($19) or Sovereign AI Bundle ($59)
- Pay $19 USDC/USDT on Base, Arbitrum, Polygon, Ethereum, or Optimism to \`${PAY_TO_ADDRESS}\` (gewenbo.eth) or via PayPal at ${PAYMENT_PORTAL}.
- Full 117-Kit Bundle: ${HUB_URL}
`;
}
