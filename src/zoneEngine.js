/**
 * ZoneGuard x402 Live DNS, Dangling CNAME Takeover, Certificate Transparency (crt.sh)
 * & Zonefile / Terraform DNS Firewall Engine (SSRF-guarded, zero external npm dependencies).
 */

import dns from "node:dns/promises";
import net from "node:net";

export const TAKEOVER_SIGNATURES = [
  {
    id: "github-pages",
    provider: "GitHub Pages",
    cnameRegex: /\.github\.io\.?$/i,
    bodyRegex: /There isn't a GitHub Pages site here|For root URLs \(like http:\/\/example\.com\/\) you must provide an index\.html file/i,
    severity: "CRITICAL",
  },
  {
    id: "aws-s3",
    provider: "AWS S3",
    cnameRegex: /\.s3(?:[.-][a-z0-9-]+)?\.amazonaws\.com\.?$/i,
    bodyRegex: /NoSuchBucket|The specified bucket does not exist/i,
    severity: "CRITICAL",
  },
  {
    id: "heroku",
    provider: "Heroku",
    cnameRegex: /\.(?:herokuapp\.com|herokudns\.com)\.?$/i,
    bodyRegex: /No such app|herokucdn\.com\/error-pages\/no-such-app\.html/i,
    severity: "CRITICAL",
  },
  {
    id: "vercel",
    provider: "Vercel",
    cnameRegex: /(?:^|\.)(?:vercel-dns\.com|vercel\.app)\.?$/i,
    bodyRegex: /The deployment could not be found|DEPLOYMENT_NOT_FOUND/i,
    severity: "HIGH",
  },
  {
    id: "netlify",
    provider: "Netlify",
    cnameRegex: /\.(?:netlify\.app|netlify\.com)\.?$/i,
    bodyRegex: /Not Found - Request ID/i,
    severity: "HIGH",
  },
  {
    id: "surge",
    provider: "Surge.sh",
    cnameRegex: /\.surge\.sh\.?$/i,
    bodyRegex: /project not found/i,
    severity: "CRITICAL",
  },
  {
    id: "shopify",
    provider: "Shopify",
    cnameRegex: /\.myshopify\.com\.?$/i,
    bodyRegex: /Sorry, this shop is currently unavailable/i,
    severity: "HIGH",
  },
  {
    id: "fly-io",
    provider: "Fly.io",
    cnameRegex: /\.fly\.dev\.?$/i,
    bodyRegex: /404 Not Found|Could not find App/i,
    severity: "HIGH",
  },
  {
    id: "azure",
    provider: "Azure App Service",
    cnameRegex: /\.(?:azurewebsites\.net|cloudapp\.net|trafficmanager\.net)\.?$/i,
    bodyRegex: /404 Web Site not found|Error 404 - Web app not found/i,
    severity: "CRITICAL",
  },
  {
    id: "readthedocs",
    provider: "Read the Docs",
    cnameRegex: /\.readthedocs\.(?:io|org)\.?$/i,
    bodyRegex: /unknown to Read the Docs/i,
    severity: "HIGH",
  },
  {
    id: "ghost",
    provider: "Ghost(Pro)",
    cnameRegex: /\.ghost\.io\.?$/i,
    bodyRegex: /The thing you were looking for is no longer here/i,
    severity: "HIGH",
  },
  {
    id: "zendesk",
    provider: "Zendesk",
    cnameRegex: /\.zendesk\.com\.?$/i,
    bodyRegex: /Help Center Closed/i,
    severity: "HIGH",
  },
  {
    id: "bitbucket",
    provider: "Bitbucket",
    cnameRegex: /\.bitbucket\.io\.?$/i,
    bodyRegex: /Repository not found/i,
    severity: "HIGH",
  },
  {
    id: "cloudflare-pages",
    provider: "Cloudflare Pages",
    cnameRegex: /\.pages\.dev\.?$/i,
    bodyRegex: /Nothing is here yet|Deployment not found/i,
    severity: "HIGH",
  },
];

export const SAMPLE_DANGLING_ZONE = `; Production DNS export for acme-saas.example
$ORIGIN acme-saas.example.
$TTL 86400
@       IN  NS      ns1.single-dns.example.
@       IN  TXT     "v=spf1 include:_spf.google.com include:sendgrid.net +all"
_dmarc  IN  TXT     "v=DMARC1; p=none; rua=mailto:sec@acme-saas.example"
docs    IN  CNAME   acme-docs.github.io.
assets  IN  CNAME   acme-legacy-assets.s3.amazonaws.com.
legacy  IN  CNAME   acme-old-api.herokuapp.com.
vpn     IN  A       10.24.8.15
@       IN  MX 10   dead-mx-host.invalid-example.org.`;

export const SAMPLE_TERRAFORM_DNS = `resource "aws_route53_record" "app_preview" {
  zone_id = aws_route53_zone.main.zone_id
  name    = "preview.acme-saas.example"
  type    = "CNAME"
  ttl     = 300
  records = ["acme-preview-2025.herokuapp.com"]
}

resource "cloudflare_record" "internal_admin" {
  zone_id = var.cf_zone_id
  name    = "admin-vpn"
  value   = "192.168.10.45"
  type    = "A"
}

resource "cloudflare_record" "spf" {
  zone_id = var.cf_zone_id
  name    = "@"
  value   = "v=spf1 include:_spf.google.com ?all"
  type    = "TXT"
}`;

export const SAMPLE_HARDENED_ZONE = `$ORIGIN hardened-saas.example.
$TTL 300
@       IN  NS      ns1.cloudflare.com.
@       IN  NS      ns2.cloudflare.com.
@       IN  CAA     0 issue "letsencrypt.org"
@       IN  CAA     0 iodef "mailto:security@hardened-saas.example"
@       IN  TXT     "v=spf1 include:_spf.google.com -all"
_dmarc  IN  TXT     "v=DMARC1; p=reject; pct=100; adkim=s; aspf=s; rua=mailto:dmarc@hardened-saas.example"
app     IN  A       203.0.113.42
@       IN  MX 10   aspmx.l.google.com.`;

export const SAMPLE_CT_RECORDS = [
  { common_name: "acme-saas.example", name_value: "acme-saas.example\nwww.acme-saas.example", issuer_name: "C=US, O=Let's Encrypt, CN=R10" },
  { common_name: "*.acme-saas.example", name_value: "*.acme-saas.example", issuer_name: "C=US, O=Let's Encrypt, CN=R10" },
  { common_name: "staging.acme-saas.example", name_value: "staging.acme-saas.example\ndev-api.acme-saas.example", issuer_name: "C=US, O=Google Trust Services, CN=WE1" },
  { common_name: "internal-admin.acme-saas.example", name_value: "internal-admin.acme-saas.example", issuer_name: "C=US, O=DigiCert Inc, CN=DigiCert Global G2 TLS" },
];

export function isPrivateIpAddress(ip) {
  const s = String(ip || "").trim().toLowerCase();
  if (!net.isIP(s)) return false;
  if (net.isIPv4(s)) {
    const parts = s.split(".").map(Number);
    if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
    return false;
  }
  return (
    s === "::1" ||
    s === "::" ||
    s.startsWith("fe80:") ||
    s.startsWith("fc") ||
    s.startsWith("fd") ||
    s.startsWith("::ffff:127.") ||
    s.startsWith("::ffff:10.") ||
    s.startsWith("::ffff:192.168.")
  );
}

export function normalizeDomainInput(raw) {
  let s = String(raw || "").trim().toLowerCase();
  if (!s) return "";
  if (s.includes("://")) {
    try {
      s = new URL(s).hostname.toLowerCase();
    } catch {
      return "";
    }
  } else {
    s = s.split("/")[0].split(":")[0].trim();
  }
  s = s.replace(/\.+$/, "");
  return s;
}

export function assertSafePublicDomain(raw) {
  const domain = normalizeDomainInput(raw);
  if (!domain) return { ok: false, error: "Empty domain name" };
  if (net.isIP(domain) || isPrivateIpAddress(domain)) {
    return { ok: false, error: "SSRF blocked: raw IP or private address is not allowed" };
  }
  if (
    domain === "localhost" ||
    domain.endsWith(".localhost") ||
    domain.endsWith(".local") ||
    domain.endsWith(".internal") ||
    domain.endsWith(".arpa")
  ) {
    return { ok: false, error: "SSRF blocked: internal/reserved domain suffix" };
  }
  if (domain.length > 253 || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(domain)) {
    return { ok: false, error: "Invalid public hostname format (e.g. sub.example.com)" };
  }
  return { ok: true, domain };
}

export function validateZoneInput(body = {}) {
  const hasDomain = typeof body.domain === "string" && body.domain.trim().length > 0;
  const hasText = typeof (body.zoneText || body.artifactText || body.configText) === "string" &&
    String(body.zoneText || body.artifactText || body.configText).trim().length > 0;
  if (!hasDomain && !hasText && body.sample !== true) {
    return { ok: false, error: "Provide a public `domain` (e.g. example.com), `zoneText` (BIND/Terraform), or `sample: true`." };
  }
  if (hasDomain) {
    const check = assertSafePublicDomain(body.domain);
    if (!check.ok) return check;
  }
  const text = String(body.zoneText || body.artifactText || body.configText || "");
  if (text.length > 262144) {
    return { ok: false, error: "zoneText exceeds 256 KB maximum limit" };
  }
  return { ok: true };
}

async function withTimeout(promise, ms = 4000, fallback = null) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((resolve) => {
        timer = setTimeout(() => resolve(fallback), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function addFinding(findings, finding) {
  if (!findings.some((f) => f.ruleId === finding.ruleId && f.target === finding.target)) {
    findings.push(finding);
  }
}

function computeRiskVerdict(findings) {
  const weights = { CRITICAL: 32, HIGH: 18, MEDIUM: 9, LOW: 4 };
  let penalty = 0;
  let criticalCount = 0;
  let highCount = 0;
  for (const f of findings) {
    penalty += weights[f.severity] || 5;
    if (f.severity === "CRITICAL") criticalCount += 1;
    if (f.severity === "HIGH") highCount += 1;
  }
  const securityScore = Math.max(0, 100 - penalty);
  const verdict = criticalCount > 0 || securityScore < 65 ? "BLOCK" : highCount > 0 || securityScore < 85 ? "WARN" : "PASS";
  return { verdict, securityScore, criticalCount, highCount };
}

export function auditZoneText({ zoneText = "", environment = "production" } = {}) {
  const text = String(zoneText || "");
  const findings = [];
  const lines = text.split(/\r?\n/);

  // Extract CNAME targets from BIND or Terraform HCL
  const cnameMatches = [];
  for (const line of lines) {
    const bindMatch = line.match(/^\s*([@\w.*-]+)\s+(?:\d+\s+)?(?:IN\s+)?CNAME\s+([a-zA-Z0-9._-]+)/i);
    if (bindMatch) cnameMatches.push({ host: bindMatch[1], target: bindMatch[2].replace(/\.+$/, "") });
  }
  const tfBlocks = text.split(/resource\s+"(?:aws_route53_record|cloudflare_record|google_dns_record_set)"/);
  for (let i = 1; i < tfBlocks.length; i++) {
    const blk = tfBlocks[i];
    const typeM = blk.match(/type\s*=\s*"([A-Z]+)"/i);
    const nameM = blk.match(/name\s*=\s*"([^"]+)"/i);
    const valM = blk.match(/(?:records\s*=\s*\[\s*"([^"]+)"|value\s*=\s*"([^"]+)")/i);
    const recType = (typeM?.[1] || "").toUpperCase();
    const recVal = (valM?.[1] || valM?.[2] || "").replace(/\.+$/, "");
    const recName = nameM?.[1] || `record_${i}`;
    if (recType === "CNAME" && recVal) cnameMatches.push({ host: recName, target: recVal });
    if (recType === "A" && isPrivateIpAddress(recVal)) {
      addFinding(findings, {
        ruleId: "ZG-09",
        severity: "MEDIUM",
        title: "Internal RFC1918 IP leaked in public Terraform DNS record",
        target: `${recName} -> ${recVal}`,
        evidence: `${recName} A ${recVal}`,
        remediation: "Remove internal RFC1918 A records from public DNS zones or move them to split-horizon private VPC DNS.",
      });
    }
  }

  for (const c of cnameMatches) {
    const matchedSig = TAKEOVER_SIGNATURES.find((sig) => sig.cnameRegex.test(c.target));
    if (matchedSig) {
      const isS3 = matchedSig.id === "aws-s3";
      addFinding(findings, {
        ruleId: isS3 ? "ZG-02" : "ZG-01",
        severity: matchedSig.severity,
        title: `${matchedSig.provider} CNAME takeover target detected (${c.host})`,
        target: `${c.host} -> ${c.target}`,
        evidence: `${c.host} CNAME ${c.target}`,
        remediation: `Verify '${c.target}' is actively claimed in your ${matchedSig.provider} account or delete the CNAME immediately.`,
      });
    }
  }

  // RFC1918 public A record check in BIND lines
  for (const line of lines) {
    const aMatch = line.match(/^\s*([@\w.*-]+)\s+(?:\d+\s+)?(?:IN\s+)?A\s+(\d{1,3}(?:\.\d{1,3}){3})/i);
    if (aMatch && isPrivateIpAddress(aMatch[2])) {
      addFinding(findings, {
        ruleId: "ZG-09",
        severity: "MEDIUM",
        title: "Internal RFC1918 IP exposed in public A record",
        target: `${aMatch[1]} -> ${aMatch[2]}`,
        evidence: aMatch[0].trim(),
        remediation: "Move private RFC1918 addresses to private VPC DNS and remove from external zonefiles.",
      });
    }
  }

  // SPF analysis
  const spfMatches = text.match(/v=spf1[^"\n]*/gi) || [];
  if (spfMatches.length === 0) {
    addFinding(findings, {
      ruleId: "ZG-04",
      severity: "HIGH",
      title: "Missing SPF TXT record in zone",
      target: "TXT v=spf1",
      evidence: "No v=spf1 policy found",
      remediation: "Publish `v=spf1 -all` (if non-sending) or include only authorized senders ending with `-all`.",
    });
  } else {
    for (const spf of spfMatches) {
      if (/\+all|\?all/i.test(spf) || !/[-~]all/i.test(spf)) {
        addFinding(findings, {
          ruleId: "ZG-04",
          severity: "HIGH",
          title: "Permissive or incomplete SPF policy (+all / ?all / missing -all)",
          target: "SPF",
          evidence: spf.trim(),
          remediation: "Terminate SPF strictly with `-all` instead of `+all` or `?all`.",
        });
      }
      const lookups = (spf.match(/\b(?:include:|a:|mx:|ptr:|exists:)/gi) || []).length;
      if (lookups > 10) {
        addFinding(findings, {
          ruleId: "ZG-04",
          severity: "MEDIUM",
          title: `SPF exceeds RFC 7208 10-DNS-lookup limit (${lookups} lookups)`,
          target: "SPF",
          evidence: spf.trim(),
          remediation: "Flatten SPF includes to stay <= 10 DNS lookups and prevent PermError bounces.",
        });
      }
    }
  }

  // DMARC analysis
  const dmarcMatch = text.match(/v=DMARC1[^"\n]*/i);
  if (!dmarcMatch) {
    addFinding(findings, {
      ruleId: "ZG-03",
      severity: "HIGH",
      title: "Missing _dmarc TXT policy",
      target: "_dmarc",
      evidence: "No v=DMARC1 record found",
      remediation: "Add `_dmarc TXT \"v=DMARC1; p=quarantine; pct=100;\"` and advance to `p=reject`.",
    });
  } else if (/p\s*=\s*none/i.test(dmarcMatch[0])) {
    addFinding(findings, {
      ruleId: "ZG-03",
      severity: "HIGH",
      title: "DMARC policy set to p=none (monitoring only, spoofing still delivered)",
      target: "_dmarc",
      evidence: dmarcMatch[0].trim(),
      remediation: "Upgrade DMARC policy from `p=none` to `p=quarantine` or `p=reject`.",
    });
  }

  // CAA record check
  if (!/\bCAA\b/i.test(text)) {
    addFinding(findings, {
      ruleId: "ZG-05",
      severity: "MEDIUM",
      title: "Missing DNS CAA record",
      target: "CAA",
      evidence: "No CAA record restricting Certificate Authorities",
      remediation: "Add `CAA 0 issue \"letsencrypt.org\"` (and your CDN CA) plus `0 iodef \"mailto:security@...\"`.",
    });
  }

  // Dangling MX invalid / localhost targets
  for (const line of lines) {
    const mxMatch = line.match(/^\s*([@\w.*-]+)\s+(?:\d+\s+)?(?:IN\s+)?MX\s+\d+\s+([a-zA-Z0-9._-]+)/i);
    if (mxMatch && /\.(?:invalid|local|internal|localhost)\.?$/i.test(mxMatch[2])) {
      addFinding(findings, {
        ruleId: "ZG-06",
        severity: "MEDIUM",
        title: "Dangling or non-routable MX mail exchanger target",
        target: mxMatch[2],
        evidence: mxMatch[0].trim(),
        remediation: "Point MX to a valid production mail exchanger or publish null MX (`0 .`).",
      });
    }
  }

  // Wildcard DNS sprawl & NS redundancy / TTL
  if (/^\s*\*\s+(?:\d+\s+)?(?:IN\s+)?(?:A|CNAME)\b/im.test(text)) {
    addFinding(findings, {
      ruleId: "ZG-07",
      severity: "MEDIUM",
      title: "Wildcard DNS record (*) increases subdomain shadowing and takeover blast radius",
      target: "*",
      evidence: "Wildcard A/CNAME entry present in zonefile",
      remediation: "Replace broad `*` wildcard records with explicit host records.",
    });
  }

  const nsRecords = lines.filter((l) => /\bIN\s+NS\b/i.test(l));
  if (nsRecords.length === 1) {
    addFinding(findings, {
      ruleId: "ZG-08",
      severity: "LOW",
      title: "Single NS record detected (no nameserver redundancy)",
      target: "NS",
      evidence: nsRecords[0].trim(),
      remediation: "Configure at least two geographically diverse authoritative NS records.",
    });
  }

  const ttlMatch = text.match(/\$TTL\s+(\d+)/i);
  if (ttlMatch && Number(ttlMatch[1]) >= 86400) {
    addFinding(findings, {
      ruleId: "ZG-08",
      severity: "LOW",
      title: `High default TTL (${ttlMatch[1]}s) slows emergency takeover rollback`,
      target: "$TTL",
      evidence: ttlMatch[0],
      remediation: "Lower default zone TTL to 300s-3600s for rapid DNS failover.",
    });
  }

  if (!/(_security|_mta-sts|_bimi)/i.test(text)) {
    addFinding(findings, {
      ruleId: "ZG-10",
      severity: "LOW",
      title: "Missing MTA-STS / BIMI / DNS security posture records",
      target: "_mta-sts / _bimi",
      evidence: "No _mta-sts or _bimi TXT record found",
      remediation: "Publish `_mta-sts` TXT and `/.well-known/security.txt` for mail transport and disclosure hygiene.",
    });
  }

  const summary = computeRiskVerdict(findings);
  return {
    ok: true,
    mode: "zonefile-audit",
    environment,
    ...summary,
    findingsCount: findings.length,
    cnameTargetsChecked: cnameMatches.length,
    findings,
  };
}

async function resolveLiveHttpFingerprint(domain, providerSig, fetchFn) {
  for (const proto of ["https", "http"]) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3500);
    try {
      const resp = await fetchFn(`${proto}://${domain}/`, {
        method: "GET",
        redirect: "manual",
        signal: ctrl.signal,
        headers: { "User-Agent": "ZoneGuard-x402/1.0 (+https://zoneguard.psyverse.fun)" },
      });
      const text = (await resp.text()).slice(0, 8192);
      const matched = providerSig.bodyRegex.test(text);
      return {
        probedUrl: `${proto}://${domain}/`,
        status: resp.status,
        fingerprintMatched: matched,
      };
    } catch {
      // try next protocol
    } finally {
      clearTimeout(timer);
    }
  }
  return { probedUrl: `https://${domain}/`, status: 0, fingerprintMatched: false };
}

export async function probeLiveDomain(
  rawDomain,
  { dnsApi = dns, fetchFn = globalThis.fetch } = {}
) {
  const safe = assertSafePublicDomain(rawDomain);
  if (!safe.ok) return { ok: false, error: safe.error };
  const domain = safe.domain;

  const [cnames, aRecords, nsRecords, mxRecords, txtRecords, dmarcRecords, caaRecords] = await Promise.all([
    withTimeout(dnsApi.resolveCname(domain).catch(() => []), 3500, []),
    withTimeout(dnsApi.resolve4(domain).catch(() => []), 3500, []),
    withTimeout(dnsApi.resolveNs(domain).catch(() => []), 3500, []),
    withTimeout(dnsApi.resolveMx(domain).catch(() => []), 3500, []),
    withTimeout(dnsApi.resolveTxt(domain).catch(() => []), 3500, []),
    withTimeout(dnsApi.resolveTxt(`_dmarc.${domain}`).catch(() => []), 3500, []),
    withTimeout(dnsApi.resolveCaa ? dnsApi.resolveCaa(domain).catch(() => []) : Promise.resolve([]), 3500, []),
  ]);

  const findings = [];
  const cnameList = Array.isArray(cnames) ? cnames.map((c) => String(c).replace(/\.+$/, "")) : [];
  const aList = Array.isArray(aRecords) ? aRecords : [];
  const nsList = Array.isArray(nsRecords) ? nsRecords : [];
  const mxList = Array.isArray(mxRecords) ? mxRecords : [];
  const txtStrings = (Array.isArray(txtRecords) ? txtRecords : []).map((row) =>
    Array.isArray(row) ? row.join("") : String(row)
  );
  const dmarcStrings = (Array.isArray(dmarcRecords) ? dmarcRecords : []).map((row) =>
    Array.isArray(row) ? row.join("") : String(row)
  );
  const caaList = Array.isArray(caaRecords) ? caaRecords : [];

  const takeoverProbes = [];
  for (const target of cnameList) {
    const sig = TAKEOVER_SIGNATURES.find((s) => s.cnameRegex.test(target));
    if (sig) {
      const targetIps = await withTimeout(dnsApi.resolve4(target).catch(() => []), 3000, []);
      const httpProbe = await resolveLiveHttpFingerprint(domain, sig, fetchFn);
      takeoverProbes.push({
        cnameTarget: target,
        provider: sig.provider,
        targetResolvedIps: targetIps.length,
        ...httpProbe,
      });
      if (httpProbe.fingerprintMatched || (targetIps.length === 0 && aList.length === 0)) {
        addFinding(findings, {
          ruleId: sig.id === "aws-s3" ? "ZG-02" : "ZG-01",
          severity: sig.severity,
          title: `Dangling ${sig.provider} CNAME takeover confirmed on ${domain}`,
          target: `${domain} -> ${target}`,
          evidence: httpProbe.fingerprintMatched
            ? `HTTP ${httpProbe.status} matched unclaimed ${sig.provider} fingerprint`
            : `CNAME target ${target} resolved 0 A records`,
          remediation: `Immediately claim '${target}' in ${sig.provider} or remove the CNAME record for '${domain}'.`,
        });
      }
    }
  }

  for (const ip of aList) {
    if (isPrivateIpAddress(ip)) {
      addFinding(findings, {
        ruleId: "ZG-09",
        severity: "MEDIUM",
        title: `Public DNS returns private RFC1918 IP (${ip})`,
        target: `${domain} -> ${ip}`,
        evidence: `${domain} A ${ip}`,
        remediation: "Remove RFC1918 internal IP from public DNS.",
      });
    }
  }

  const spfRecords = txtStrings.filter((t) => /v=spf1/i.test(t));
  const isApexOrMail = nsList.length > 0 || mxList.length > 0 || spfRecords.length > 0;
  if (isApexOrMail) {
    if (spfRecords.length === 0) {
      addFinding(findings, {
        ruleId: "ZG-04",
        severity: "HIGH",
        title: `No SPF TXT record published on ${domain}`,
        target: domain,
        evidence: "Missing v=spf1 record",
        remediation: `Publish TXT "v=spf1 -all" or authorized sender includes with -all on ${domain}.`,
      });
    } else {
      for (const spf of spfRecords) {
        if (/\+all|\?all/i.test(spf) || !/[-~]all/i.test(spf)) {
          addFinding(findings, {
            ruleId: "ZG-04",
            severity: "HIGH",
            title: "Permissive SPF (+all / ?all) allows email spoofing",
            target: domain,
            evidence: spf,
            remediation: "Change SPF terminator to `-all`.",
          });
        }
      }
    }

    const dmarcJoined = dmarcStrings.find((t) => /v=DMARC1/i.test(t));
    if (!dmarcJoined) {
      addFinding(findings, {
        ruleId: "ZG-03",
        severity: "HIGH",
        title: `Missing _dmarc.${domain} policy`,
        target: `_dmarc.${domain}`,
        evidence: "No DMARC TXT record resolved",
        remediation: `Publish _dmarc.${domain} TXT "v=DMARC1; p=quarantine; pct=100;".`,
      });
    } else if (/p\s*=\s*none/i.test(dmarcJoined)) {
      addFinding(findings, {
        ruleId: "ZG-03",
        severity: "HIGH",
        title: "DMARC policy is p=none (no spoofing enforcement)",
        target: `_dmarc.${domain}`,
        evidence: dmarcJoined,
        remediation: "Upgrade DMARC policy from `p=none` to `p=quarantine` or `p=reject`.",
      });
    }

    if (caaList.length === 0) {
      addFinding(findings, {
        ruleId: "ZG-05",
        severity: "MEDIUM",
        title: `Missing CAA record on ${domain}`,
        target: domain,
        evidence: "Any public CA can issue certificates for this domain",
        remediation: `Add CAA 0 issue "letsencrypt.org" (and your CDN CA) on ${domain}.`,
      });
    }

    if (nsList.length === 1) {
      addFinding(findings, {
        ruleId: "ZG-08",
        severity: "LOW",
        title: "Single authoritative nameserver detected",
        target: domain,
        evidence: `NS: ${nsList.join(", ")}`,
        remediation: "Use at least two diverse authoritative nameservers.",
      });
    }
  }

  const summary = computeRiskVerdict(findings);
  return {
    ok: true,
    mode: "live-dns-probe",
    domain,
    ...summary,
    findingsCount: findings.length,
    records: {
      cname: cnameList,
      a: aList,
      ns: nsList,
      mxCount: mxList.length,
      spfCount: spfRecords.length,
      dmarcCount: dmarcStrings.length,
      caaCount: caaList.length,
    },
    takeoverProbes,
    findings,
  };
}

export function analyzeCtRecords(domain, rows = []) {
  const hostSet = new Set();
  const wildcards = new Set();
  const riskyPrefixes = new Set();
  const issuers = new Set();

  for (const row of rows) {
    const issuer = String(row.issuer_name || "");
    const orgMatch = issuer.match(/O=([^,]+)/i);
    if (orgMatch) issuers.add(orgMatch[1].trim());
    const rawNames = `${row.common_name || ""}\n${row.name_value || ""}`
      .split(/[\n,\s]+/)
      .map((s) => s.trim().toLowerCase().replace(/\.+$/, ""))
      .filter(Boolean);
    for (const host of rawNames) {
      if (!host.endsWith(domain)) continue;
      hostSet.add(host);
      if (host.startsWith("*.")) wildcards.add(host);
      if (/(?:^|\.)(staging|dev|test|internal|admin|vpn|beta|sandbox|preprod|qa)[.-]/.test(host)) {
        riskyPrefixes.add(host);
      }
    }
  }

  const findings = [];
  if (wildcards.size > 0) {
    addFinding(findings, {
      ruleId: "ZG-07",
      severity: "MEDIUM",
      title: `Certificate Transparency shows ${wildcards.size} wildcard certificate(s)`,
      target: Array.from(wildcards).slice(0, 5).join(", "),
      evidence: `Wildcards: ${Array.from(wildcards).slice(0, 5).join(", ")}`,
      remediation: "Prefer scoped single-host TLS certificates on edge hosts and restrict CAs via DNS CAA.",
    });
  }
  if (riskyPrefixes.size > 0) {
    addFinding(findings, {
      ruleId: "ZG-07",
      severity: "HIGH",
      title: `${riskyPrefixes.size} internal/staging subdomain(s) publicly exposed in CT logs`,
      target: Array.from(riskyPrefixes).slice(0, 5).join(", "),
      evidence: `Exposed hosts: ${Array.from(riskyPrefixes).slice(0, 8).join(", ")}`,
      remediation: "Verify exposed staging/admin subdomains require auth, aren't dangling CNAMEs, and use internal CAs where possible.",
    });
  }

  const summary = computeRiskVerdict(findings);
  return {
    ok: true,
    mode: "ct-log-audit",
    domain,
    ...summary,
    findingsCount: findings.length,
    totalCertRowsScanned: rows.length,
    uniqueHostnamesCount: hostSet.size,
    wildcardCount: wildcards.size,
    exposedStagingCount: riskyPrefixes.size,
    issuers: Array.from(issuers).slice(0, 12),
    wildcards: Array.from(wildcards).slice(0, 20),
    exposedStagingHosts: Array.from(riskyPrefixes).slice(0, 25),
    sampleHostnames: Array.from(hostSet).slice(0, 40),
    findings,
  };
}

export async function auditCtSubdomains(rawDomain, { fetchFn = globalThis.fetch } = {}) {
  const safe = assertSafePublicDomain(rawDomain);
  if (!safe.ok) return { ok: false, error: safe.error };
  const domain = safe.domain;
  const url = `https://crt.sh/?q=%25.${encodeURIComponent(domain)}&output=json`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    const resp = await fetchFn(url, {
      method: "GET",
      signal: ctrl.signal,
      headers: {
        Accept: "application/json",
        "User-Agent": "ZoneGuard-x402/1.0 (+https://zoneguard.psyverse.fun)",
      },
    });
    if (!resp.ok) {
      return {
        ok: true,
        mode: "ct-log-audit",
        domain,
        source: "crt.sh",
        liveStatus: `upstream_http_${resp.status}`,
        verdict: "WARN",
        securityScore: 80,
        uniqueHostnamesCount: 0,
        findingsCount: 0,
        findings: [],
        note: "crt.sh temporarily throttled; retry in a few seconds or supply zoneText for deterministic local audit.",
      };
    }
    const rows = await resp.json();
    const result = analyzeCtRecords(domain, Array.isArray(rows) ? rows : []);
    return { ...result, source: "crt.sh", liveStatus: "live_200" };
  } catch (err) {
    return {
      ok: true,
      mode: "ct-log-audit",
      domain,
      source: "crt.sh",
      liveStatus: "upstream_timeout",
      verdict: "WARN",
      securityScore: 80,
      uniqueHostnamesCount: 0,
      findingsCount: 0,
      findings: [],
      note: `crt.sh timed out (${err?.message || "timeout"}); retry or run local zonefile audit.`,
    };
  } finally {
    clearTimeout(timer);
  }
}

export function hardenZoneDns({ domain = "acme-saas.example", zoneText = "", ca = "letsencrypt.org", securityEmail = "" } = {}) {
  const cleanDomain = normalizeDomainInput(domain) || "acme-saas.example";
  const contact = securityEmail || `security@${cleanDomain}`;
  const audit = zoneText ? auditZoneText({ zoneText }) : getSampleProbe("dangling_cname_takeover_zone");

  const hardenedRecords = [
    `$ORIGIN ${cleanDomain}.`,
    `$TTL 300`,
    `@       IN  CAA     0 issue "${ca}"`,
    `@       IN  CAA     0 issuewild ";"`,
    `@       IN  CAA     0 iodef "mailto:${contact}"`,
    `@       IN  TXT     "v=spf1 include:_spf.google.com -all"`,
    `_dmarc  IN  TXT     "v=DMARC1; p=reject; pct=100; adkim=s; aspf=s; rua=mailto:${contact}"`,
    `_mta-sts IN TXT     "v=STSv1; id=20261231"`,
  ].join("\n");

  const githubActionYaml = `name: ZoneGuard Daily Subdomain Takeover Watchdog
on:
  schedule:
    - cron: "0 4 * * *"
  pull_request:
    paths: ["infra/**", "*.tf", "*.zone"]
jobs:
  zoneguard:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: "20"
      - run: npx -y github:gewenbo01-debug/zoneguard-x402 --scan-dir .`;

  return {
    ok: true,
    domain: cleanDomain,
    beforeScore: audit.securityScore,
    beforeVerdict: audit.verdict,
    findingsFixed: audit.findingsCount,
    hardenedRecords,
    githubActionYaml,
    steps: [
      "Delete all dangling CNAME records pointing to unclaimed GitHub Pages, S3, Heroku, or Vercel resources.",
      "Publish CAA records restricting issuance (`issue` + `issuewild \";\"` to block wildcard certs if unused).",
      "Enforce SPF `-all` and DMARC `p=reject; pct=100;`.",
      "Enable the daily GitHub Actions watchdog to block RFC1918 and stale Terraform DNS PRs.",
    ],
  };
}

export function calculateZoneTco({
  domainsCount = 10,
  monthlyEasmSaasUsd = 199,
  deploymentsPerMonth = 40,
  takeoverIncidentCostUsd = 7500,
} = {}) {
  const domains = Math.max(1, Number(domainsCount) || 10);
  const monthlySaas = Math.max(0, Number(monthlyEasmSaasUsd) || 0);
  const deploys = Math.max(1, Number(deploymentsPerMonth) || 40);
  const incidentCost = Math.max(0, Number(takeoverIncidentCostUsd) || 7500);

  const annualSaasCostUsd = Number((monthlySaas * 12).toFixed(2));
  const annualIncidentRiskAvoidedUsd = Number((incidentCost * Math.min(2, domains * 0.08)).toFixed(2));
  const kitCostUsd = 19;
  const netFirstYearSavingsUsd = Number((annualSaasCostUsd + annualIncidentRiskAvoidedUsd - kitCostUsd).toFixed(2));
  const monthlyBreakEvenHours = monthlySaas > 0 ? Number(((kitCostUsd / monthlySaas) * 720).toFixed(1)) : 0;

  return {
    ok: true,
    domainsCount: domains,
    deploymentsPerMonth: deploys,
    annualSaasCostUsd,
    annualIncidentRiskAvoidedUsd,
    zoneGuardKitOneTimeUsd: kitCostUsd,
    netFirstYearSavingsUsd,
    paybackHours: monthlyBreakEvenHours,
  };
}

export function getSampleProbe(scenario = "dangling_cname_takeover_zone") {
  if (scenario === "terraform_dns_leak") {
    return { scenario, ...auditZoneText({ zoneText: SAMPLE_TERRAFORM_DNS, environment: "terraform-ci" }) };
  }
  if (scenario === "hardened_dns_zone") {
    return { scenario, ...auditZoneText({ zoneText: SAMPLE_HARDENED_ZONE, environment: "production" }) };
  }
  if (scenario === "ct_wildcard_staging_sprawl") {
    return { scenario, ...analyzeCtRecords("acme-saas.example", SAMPLE_CT_RECORDS) };
  }
  return {
    scenario: "dangling_cname_takeover_zone",
    ...auditZoneText({ zoneText: SAMPLE_DANGLING_ZONE, environment: "production" }),
  };
}

export function generateZoneFixtures() {
  return {
    ok: true,
    fixtureCount: 4,
    fixtures: [
      {
        id: "dangling_cname_takeover_zone",
        expectedVerdict: "BLOCK",
        payload: { zoneText: SAMPLE_DANGLING_ZONE },
      },
      {
        id: "terraform_dns_leak",
        expectedVerdict: "BLOCK",
        payload: { zoneText: SAMPLE_TERRAFORM_DNS },
      },
      {
        id: "ct_wildcard_staging_sprawl",
        expectedVerdict: "WARN",
        payload: { domain: "acme-saas.example", sample: true },
      },
      {
        id: "hardened_dns_zone",
        expectedVerdict: "PASS",
        payload: { zoneText: SAMPLE_HARDENED_ZONE },
      },
    ],
  };
}
