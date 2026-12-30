import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CANONICAL_URL,
  PAY_TO_ADDRESS,
  PRICING,
  SERVICE_ID,
  SERVICE_NAME,
  SERVICE_VERSION,
  ZONEGUARD_GUIDES,
} from "./config.js";
import { buildLlmsTxt, buildMcpManifest, buildOpenApiSpec, buildX402Catalog } from "./discovery.js";
import { MCP_TOOLS, handleMcpRequest } from "./mcp.js";
import { renderBadgeSvg, renderGuidePage, renderHomePage, renderReportPage } from "./pages.js";
import {
  SAMPLE_DANGLING_ZONE,
  assertSafePublicDomain,
  auditCtSubdomains,
  auditZoneText,
  calculateZoneTco,
  generateZoneFixtures,
  getSampleProbe,
  hardenZoneDns,
  probeLiveDomain,
  validateZoneInput,
} from "./zoneEngine.js";
import {
  buildSampleZipBuffer,
  buildZipBuffer,
  getKitManifest,
  verifyKitToken,
  verifyOnChainStablecoinOrder,
} from "./txVerifier.js";
import {
  buildCompactPaymentHeader,
  buildPaymentRequiredBody,
  encodeBase64Json,
  extractPaymentHeader,
  verifyAndSettleX402,
} from "./x402.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, "..", "public");

function corsHeaders(extra = {}) {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, HEAD, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, PAYMENT-SIGNATURE, X-PAYMENT, Authorization",
    "Access-Control-Expose-Headers": "PAYMENT-REQUIRED, PAYMENT-RESPONSE, X-PAYMENT-RESPONSE",
    ...extra,
  };
}

function sendRaw(req, res, statusCode, body, headers = {}) {
  res.writeHead(statusCode, corsHeaders(headers));
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  res.end(body);
}

function sendJson(req, res, statusCode, data, extraHeaders = {}) {
  sendRaw(req, res, statusCode, JSON.stringify(data, null, 2), {
    "Content-Type": "application/json; charset=utf-8",
    ...extraHeaders,
  });
}

function sendHtml(req, res, statusCode, html) {
  sendRaw(req, res, statusCode, html, {
    "Content-Type": "text/html; charset=utf-8",
  });
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

function getBaseUrl(req) {
  const host = req.headers["x-forwarded-host"] || req.headers.host || "";
  if (host.includes("zoneguard.psyverse.fun")) return CANONICAL_URL;
  if (!host) return CANONICAL_URL;
  const proto =
    req.headers["x-forwarded-proto"] ||
    (host.startsWith("127.0.0.1") || host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

async function handlePaidX402Route({
  req,
  res,
  baseUrl,
  amountAtomic,
  description,
  bazaarMeta,
  validateInput,
  runner,
}) {
  const resourceUrl = `${baseUrl}${new URL(req.url, baseUrl).pathname}`;
  const paymentPayload = extractPaymentHeader(req.headers);

  if (!paymentPayload) {
    const body = buildPaymentRequiredBody({ amountAtomic, resourceUrl, description, bazaarMeta });
    const encoded = encodeBase64Json(body);
    return sendJson(req, res, 402, body, {
      "PAYMENT-REQUIRED":
        encoded.length <= 8192 ? encoded : buildCompactPaymentHeader({ amountAtomic, resourceUrl, description }),
    });
  }

  const inputCheck = validateInput ? validateInput() : { ok: true };
  if (inputCheck && !inputCheck.ok) {
    return sendJson(req, res, 400, { error: inputCheck.error || "Invalid input" });
  }

  let settled;
  try {
    settled = await verifyAndSettleX402({ paymentPayload, amountAtomic, resourceUrl, description });
  } catch (err) {
    return sendJson(req, res, 400, { error: err?.message || "Invalid payment payload" });
  }

  if (!settled.ok) {
    const body = {
      ...buildPaymentRequiredBody({ amountAtomic, resourceUrl, description, bazaarMeta }),
      verificationFailedReason: settled.reason,
    };
    const encoded = encodeBase64Json(body);
    return sendJson(req, res, 402, body, {
      "PAYMENT-REQUIRED":
        encoded.length <= 8192 ? encoded : buildCompactPaymentHeader({ amountAtomic, resourceUrl, description }),
    });
  }

  const result = await runner();
  const receiptHeader = encodeBase64Json({
    success: true,
    settlement: settled.settlement,
  });
  return sendJson(req, res, 200, { ...result, paymentSettled: true }, {
    "PAYMENT-RESPONSE": receiptHeader,
    "X-PAYMENT-RESPONSE": receiptHeader,
  });
}

function servePublicAsset(req, res, filename, contentType) {
  const filePath = path.join(PUBLIC_DIR, filename);
  if (!fs.existsSync(filePath)) return false;
  const buf = fs.readFileSync(filePath);
  sendRaw(req, res, 200, buf, {
    "Content-Type": contentType,
    "Cache-Control": "public, max-age=3600",
  });
  return true;
}

export async function routeRequest(req, res) {
  try {
    if (req.method === "OPTIONS") {
      res.writeHead(204, corsHeaders());
      res.end();
      return;
    }

    const baseUrl = getBaseUrl(req);
    const parsedUrl = new URL(req.url || "/", baseUrl);
    const pathname = parsedUrl.pathname;

    if (pathname === "/" && (req.method === "GET" || req.method === "HEAD")) {
      return sendHtml(req, res, 200, renderHomePage());
    }
    if (pathname === "/icon.svg" && (req.method === "GET" || req.method === "HEAD")) {
      if (servePublicAsset(req, res, "icon.svg", "image/svg+xml")) return;
    }
    if (pathname === "/og.png" && (req.method === "GET" || req.method === "HEAD")) {
      if (servePublicAsset(req, res, "og.png", "image/png")) return;
    }
    if (pathname === "/robots.txt" && (req.method === "GET" || req.method === "HEAD")) {
      return sendRaw(req, res, 200, `User-agent: *\nAllow: /\nSitemap: ${CANONICAL_URL}/sitemap.xml\n`, {
        "Content-Type": "text/plain; charset=utf-8",
      });
    }
    if (pathname === "/sitemap.xml" && (req.method === "GET" || req.method === "HEAD")) {
      const urls = [`${CANONICAL_URL}/`, ...ZONEGUARD_GUIDES.map((g) => `${CANONICAL_URL}/guides/${g.slug}`)];
      const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
        .map((u) => `  <url><loc>${u}</loc></url>`)
        .join("\n")}\n</urlset>`;
      return sendRaw(req, res, 200, xml, { "Content-Type": "application/xml; charset=utf-8" });
    }
    if (pathname === "/llms.txt" && (req.method === "GET" || req.method === "HEAD")) {
      return sendRaw(req, res, 200, buildLlmsTxt(baseUrl), { "Content-Type": "text/plain; charset=utf-8" });
    }
    if (pathname === "/openapi.json" && (req.method === "GET" || req.method === "HEAD")) {
      return sendJson(req, res, 200, buildOpenApiSpec(baseUrl));
    }
    if ((pathname === "/.well-known/x402" || pathname === "/.well-known/x402.json") && (req.method === "GET" || req.method === "HEAD")) {
      return sendJson(req, res, 200, buildX402Catalog(baseUrl));
    }
    if ((pathname === "/.well-known/mcp.json" || pathname === "/.well-known/mcp") && (req.method === "GET" || req.method === "HEAD")) {
      return sendJson(req, res, 200, buildMcpManifest(baseUrl));
    }

    if (pathname.startsWith("/guides/") && (req.method === "GET" || req.method === "HEAD")) {
      const slug = pathname.replace("/guides/", "").replace(/\/+$/, "");
      const guide = ZONEGUARD_GUIDES.find((g) => g.slug === slug);
      if (guide) return sendHtml(req, res, 200, renderGuidePage(guide));
    }

    if (pathname === "/report" && (req.method === "GET" || req.method === "HEAD")) {
      const scenario = parsedUrl.searchParams.get("scenario") || "dangling_cname_takeover_zone";
      return sendHtml(req, res, 200, renderReportPage(scenario, getSampleProbe(scenario)));
    }
    if (pathname === "/badge.svg" && (req.method === "GET" || req.method === "HEAD")) {
      const scenario = parsedUrl.searchParams.get("scenario") || "hardened_dns_zone";
      return sendRaw(req, res, 200, renderBadgeSvg(getSampleProbe(scenario)), {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "public, max-age=300",
      });
    }

    if (pathname === "/api/health" && (req.method === "GET" || req.method === "HEAD")) {
      return sendJson(req, res, 200, {
        ok: true,
        service: SERVICE_NAME,
        serviceId: SERVICE_ID,
        version: SERVICE_VERSION,
        canonicalUrl: CANONICAL_URL,
        payTo: PAY_TO_ADDRESS,
        network: "eip155:8453",
        pricing: PRICING,
        mcpTools: MCP_TOOLS.length,
        kit: getKitManifest(),
      });
    }
    if (pathname === "/api/kit-manifest" && (req.method === "GET" || req.method === "HEAD")) {
      return sendJson(req, res, 200, getKitManifest());
    }
    if (pathname === "/api/sample/probe" && (req.method === "GET" || req.method === "HEAD")) {
      const scenario = parsedUrl.searchParams.get("scenario") || "dangling_cname_takeover_zone";
      return sendJson(req, res, 200, getSampleProbe(scenario));
    }
    if (pathname === "/api/sample/ct" && (req.method === "GET" || req.method === "HEAD")) {
      return sendJson(req, res, 200, getSampleProbe("ct_wildcard_staging_sprawl"));
    }
    if (pathname === "/api/sample/tco" && (req.method === "GET" || req.method === "HEAD")) {
      return sendJson(
        req,
        res,
        200,
        calculateZoneTco({
          domainsCount: Number(parsedUrl.searchParams.get("domainsCount") || 10),
          monthlyEasmSaasUsd: Number(parsedUrl.searchParams.get("monthlyEasmSaasUsd") || 199),
          deploymentsPerMonth: Number(parsedUrl.searchParams.get("deploymentsPerMonth") || 40),
          takeoverIncidentCostUsd: Number(parsedUrl.searchParams.get("takeoverIncidentCostUsd") || 7500),
        })
      );
    }
    if (pathname === "/api/sample/fixtures" && (req.method === "GET" || req.method === "HEAD")) {
      return sendJson(req, res, 200, generateZoneFixtures());
    }
    if (pathname === "/api/sample-kit" && (req.method === "GET" || req.method === "HEAD")) {
      const buf = buildSampleZipBuffer();
      return sendRaw(req, res, 200, buf, {
        "Content-Type": "application/zip",
        "Content-Disposition": 'attachment; filename="zoneguard-sample-kit.zip"',
      });
    }

    if (pathname === "/api/preview" && req.method === "POST") {
      const body = await readJsonBody(req);
      const mode = body.mode || "probe";
      if (mode === "tco") return sendJson(req, res, 200, calculateZoneTco(body));
      if (mode === "harden") return sendJson(req, res, 200, hardenZoneDns(body));
      if (mode === "ct") {
        if (body.domain) {
          const check = assertSafePublicDomain(body.domain);
          if (!check.ok) return sendJson(req, res, 400, { error: check.error });
          return sendJson(req, res, 200, await auditCtSubdomains(body.domain));
        }
        return sendJson(req, res, 200, getSampleProbe("ct_wildcard_staging_sprawl"));
      }
      if (body.domain) {
        const check = assertSafePublicDomain(body.domain);
        if (!check.ok) return sendJson(req, res, 400, { error: check.error });
        return sendJson(req, res, 200, await probeLiveDomain(body.domain));
      }
      if (body.zoneText || body.artifactText || body.configText) {
        const check = validateZoneInput(body);
        if (!check.ok) return sendJson(req, res, 400, { error: check.error });
        return sendJson(req, res, 200, auditZoneText({ zoneText: body.zoneText || body.artifactText || body.configText }));
      }
      return sendJson(req, res, 200, getSampleProbe(body.scenario || "dangling_cname_takeover_zone"));
    }

    if (pathname === "/api/verify-tx" && req.method === "POST") {
      const body = await readJsonBody(req);
      const result = await verifyOnChainStablecoinOrder({ chain: body.chain, txHash: body.txHash });
      return sendJson(req, res, result.ok ? 200 : 400, result);
    }

    if ((pathname === "/api/download" || pathname === "/api/download-kit") && (req.method === "GET" || req.method === "HEAD")) {
      const token = parsedUrl.searchParams.get("token") || "";
      const check = verifyKitToken(token);
      if (!check.valid) return sendJson(req, res, 403, { error: check.reason });
      const zipBuf = buildZipBuffer();
      return sendRaw(req, res, 200, zipBuf, {
        "Content-Type": "application/zip",
        "Content-Disposition": 'attachment; filename="zoneguard-dns-kit-v1.0.zip"',
      });
    }

    if (pathname === "/api/zone/probe" && (req.method === "POST" || req.method === "GET")) {
      const body = req.method === "POST" ? await readJsonBody(req) : {};
      const sample = getSampleProbe("dangling_cname_takeover_zone");
      return handlePaidX402Route({
        req,
        res,
        baseUrl,
        amountAtomic: PRICING.probeAtomic,
        description: "Live DNS Dangling CNAME Subdomain Takeover & Zone Audit ($0.01 Base USDC)",
        bazaarMeta: {
          method: "POST",
          name: "ZoneGuard Live DNS Takeover Probe",
          bodyParams: {
            domain: "example.com",
            zoneText: SAMPLE_DANGLING_ZONE.slice(0, 140),
          },
          outputExample: {
            ok: true,
            verdict: sample.verdict,
            securityScore: sample.securityScore,
            findingsCount: sample.findingsCount,
          },
        },
        validateInput: () =>
          body.domain || body.zoneText || body.artifactText ? validateZoneInput(body) : { ok: true },
        runner: async () => {
          if (body.domain) return probeLiveDomain(body.domain);
          if (body.zoneText || body.artifactText) return auditZoneText({ zoneText: body.zoneText || body.artifactText });
          return getSampleProbe(body.scenario || "dangling_cname_takeover_zone");
        },
      });
    }

    if (pathname === "/api/zone/ct" && (req.method === "POST" || req.method === "GET")) {
      const body = req.method === "POST" ? await readJsonBody(req) : {};
      const sampleCt = getSampleProbe("ct_wildcard_staging_sprawl");
      return handlePaidX402Route({
        req,
        res,
        baseUrl,
        amountAtomic: PRICING.ctAtomic,
        description: "Live Certificate Transparency (crt.sh) Subdomain Audit ($0.015 Base USDC)",
        bazaarMeta: {
          method: "POST",
          name: "ZoneGuard crt.sh Subdomain Audit",
          bodyParams: {
            domain: "example.com",
          },
          outputExample: {
            ok: true,
            verdict: sampleCt.verdict,
            uniqueHostnamesCount: sampleCt.uniqueHostnamesCount,
          },
        },
        validateInput: () => (body.domain ? assertSafePublicDomain(body.domain) : { ok: true }),
        runner: async () => (body.domain ? auditCtSubdomains(body.domain) : getSampleProbe("ct_wildcard_staging_sprawl")),
      });
    }

    if (pathname === "/api/zone/harden" && (req.method === "POST" || req.method === "GET")) {
      const body = req.method === "POST" ? await readJsonBody(req) : {};
      const sampleHarden = hardenZoneDns();
      return handlePaidX402Route({
        req,
        res,
        baseUrl,
        amountAtomic: PRICING.hardenAtomic,
        description: "DNS CAA/SPF/DMARC Hardening & Watchdog Generator ($0.01 Base USDC)",
        bazaarMeta: {
          method: "POST",
          name: "ZoneGuard DNS Hardening Generator",
          bodyParams: {
            domain: "acme-saas.example",
            ca: "letsencrypt.org",
          },
          outputExample: {
            ok: true,
            beforeScore: sampleHarden.beforeScore,
            findingsFixed: sampleHarden.findingsFixed,
          },
        },
        runner: async () => hardenZoneDns(body),
      });
    }

    if (pathname === "/api/zone/fixtures" && req.method === "GET") {
      return handlePaidX402Route({
        req,
        res,
        baseUrl,
        amountAtomic: PRICING.fixturesAtomic,
        description: "Calibrated DNS Takeover & Zonefile Security Fixtures ($0.005 Base USDC)",
        bazaarMeta: {
          method: "GET",
          name: "ZoneGuard Calibrated DNS Fixtures",
          queryParams: { scenario: "all" },
          outputExample: { ok: true, fixtureCount: 4 },
        },
        runner: async () => generateZoneFixtures(),
      });
    }

    if (pathname === "/mcp") {
      if (req.method === "GET" || req.method === "HEAD") {
        return sendJson(req, res, 200, buildMcpManifest(baseUrl));
      }
      if (req.method === "POST") {
        let rpc;
        try {
          rpc = await readJsonBody(req);
        } catch (err) {
          return sendJson(req, res, 200, {
            jsonrpc: "2.0",
            id: null,
            error: { code: -32700, message: `Parse error: ${err.message}` },
          });
        }
        const reply = await handleMcpRequest(rpc, { baseUrl, headers: req.headers });
        if (reply === null) {
          res.writeHead(204, corsHeaders());
          res.end();
          return;
        }
        return sendJson(req, res, 200, reply);
      }
    }

    return sendJson(req, res, 404, { error: "Not found" });
  } catch (err) {
    return sendJson(req, res, 500, { error: err?.message || "Internal server error" });
  }
}
