import {
  BASE_USDC_ADDRESS,
  FACILITATOR_URL,
  PAYMENT_PORTAL,
  PAY_TO_ADDRESS,
  SERVICE_NAME,
} from "./config.js";
import { SAMPLE_DANGLING_ZONE, getSampleProbe } from "./zoneEngine.js";

export function buildPaymentRequirements({ amountAtomic, resourceUrl, description }) {
  return {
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
  };
}

export function buildPaymentRequiredBody({
  amountAtomic,
  resourceUrl,
  description,
  bazaarMeta = null,
}) {
  const requirements = buildPaymentRequirements({ amountAtomic, resourceUrl, description });
  const priceUsd = (Number(amountAtomic) / 1e6).toFixed(4).replace(/0+$/, "").replace(/\.$/, "");
  const method = bazaarMeta?.method || "POST";
  const queryParams = bazaarMeta?.queryParams || { scenario: "all" };
  const bodyParams = bazaarMeta?.bodyParams || {
    domain: "example.com",
    zoneText: SAMPLE_DANGLING_ZONE.slice(0, 140),
  };
  const requiredParams = bazaarMeta?.requiredParams || [];
  const sample = getSampleProbe("dangling_cname_takeover_zone");
  const outputExample = bazaarMeta?.outputExample || {
    ok: true,
    verdict: sample.verdict,
    securityScore: sample.securityScore,
    findingsCount: sample.findingsCount,
  };

  const inputInfo =
    method === "GET"
      ? { type: "http", method, queryParams }
      : { type: "http", method, bodyType: "json", body: bodyParams };

  const inputSchemaProps =
    method === "GET"
      ? {
          queryParams: {
            type: "object",
            properties: Object.fromEntries(Object.keys(queryParams).map((k) => [k, { type: "string" }])),
            required: requiredParams,
          },
        }
      : {
          bodyType: { type: "string", const: "json" },
          body: {
            type: "object",
            properties: Object.fromEntries(
              Object.entries(bodyParams).map(([k, v]) => [
                k,
                {
                  type: Array.isArray(v)
                    ? "array"
                    : typeof v === "boolean"
                    ? "boolean"
                    : typeof v === "number"
                    ? "number"
                    : typeof v === "object" && v !== null
                    ? "object"
                    : "string",
                },
              ])
            ),
            required: requiredParams,
          },
        };

  return {
    x402Version: 2,
    error: "Payment Required",
    message: `This endpoint requires $${priceUsd} USDC on Base (eip155:8453) via x402.`,
    resource: {
      url: resourceUrl,
      description,
      mimeType: "application/json",
    },
    accepts: [requirements],
    extensions: {
      bazaar: {
        name: bazaarMeta?.name || SERVICE_NAME,
        discoverable: true,
        category: "security",
        tags: ["subdomain-takeover", "dangling-cname", "crt-sh", "dns", "dmarc", "caa", "x402"],
        info: {
          input: {
            ...inputInfo,
            headers: {
              "PAYMENT-SIGNATURE": "x402 EIP-3009 USDC payment signature (Base mainnet)",
            },
          },
          output: {
            type: "json",
            example: outputExample,
          },
        },
        schema: {
          $schema: "https://json-schema.org/draft/2020-12/schema",
          type: "object",
          properties: {
            input: {
              type: "object",
              properties: {
                type: { type: "string", const: "http" },
                method: { type: "string", const: method },
                ...inputSchemaProps,
              },
              required: method === "GET" ? ["type", "method"] : ["type", "method", "bodyType", "body"],
            },
            output: {
              type: "object",
              properties: {
                ok: { type: "boolean" },
                verdict: { type: "string" },
                securityScore: { type: "number" },
              },
            },
          },
          required: ["input"],
        },
      },
    },
    paymentPortal: PAYMENT_PORTAL,
    facilitator: FACILITATOR_URL,
  };
}

export function buildCompactPaymentHeader({ amountAtomic, resourceUrl, description }) {
  return encodeBase64Json({
    x402Version: 2,
    accepts: [buildPaymentRequirements({ amountAtomic, resourceUrl, description })],
  });
}

export function encodeBase64Json(obj) {
  return Buffer.from(JSON.stringify(obj), "utf8").toString("base64");
}

export function extractPaymentHeader(headers) {
  if (!headers) return null;
  return headers["payment-signature"] || headers["x-payment"] || null;
}

export function decodePaymentHeader(rawHeader) {
  if (!rawHeader || typeof rawHeader !== "string") return null;
  try {
    const trimmed = rawHeader.trim();
    if (trimmed.startsWith("{")) return JSON.parse(trimmed);
    const json = Buffer.from(trimmed, "base64").toString("utf8");
    return JSON.parse(json);
  } catch {
    return null;
  }
}

export async function verifyAndSettleX402({
  paymentPayload,
  amountAtomic,
  resourceUrl,
  description,
}) {
  const decoded = typeof paymentPayload === "string" ? decodePaymentHeader(paymentPayload) : paymentPayload;
  if (!decoded) {
    return { ok: false, reason: "Invalid or unparseable payment header" };
  }

  const requirements = buildPaymentRequirements({ amountAtomic, resourceUrl, description });
  const x402Version = decoded.x402Version || 2;
  const body = {
    x402Version,
    paymentPayload: decoded,
    paymentRequirements: {
      ...requirements,
      maxAmountRequired: String(amountAtomic),
      network: x402Version === 1 ? "base" : "eip155:8453",
    },
  };

  try {
    const verifyRes = await fetch(`${FACILITATOR_URL}/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const verifyJson = await verifyRes.json().catch(() => ({}));
    if (!verifyRes.ok || verifyJson.isValid === false) {
      return {
        ok: false,
        reason: verifyJson.invalidReason || verifyJson.error || `Verify HTTP ${verifyRes.status}`,
      };
    }

    const settleRes = await fetch(`${FACILITATOR_URL}/settle`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const settleJson = await settleRes.json().catch(() => ({}));
    if (!settleRes.ok || settleJson.success === false) {
      return {
        ok: false,
        reason: settleJson.errorReason || settleJson.error || `Settle HTTP ${settleRes.status}`,
      };
    }
    return { ok: true, settlement: settleJson };
  } catch (err) {
    return { ok: false, reason: `Facilitator request error: ${err.message}` };
  }
}
