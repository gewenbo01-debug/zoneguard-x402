export const KIT_FILES = [
  {
    name: "README.md",
    content: `# ZoneGuard DNS & Takeover Watchdog Kit (MIT)

Self-hosted zero-dependency Node.js toolkit to catch dangling CNAME subdomain takeovers, Certificate Transparency (crt.sh) shadow hosts, and Terraform/BIND SPF/DMARC/CAA misconfigurations.

## Quick Start
\`\`\`bash
node zoneguard-probe.mjs --sample
node ci-zone-gate.mjs ./infra
\`\`\`
`,
  },
  {
    name: "zoneguard-probe.mjs",
    content: `import dns from "node:dns/promises";

export const TAKEOVER_PROVIDERS = [
  { name: "GitHub Pages", re: /\\.github\\.io\\.?$/i, sig: /There isn't a GitHub Pages site here/i },
  { name: "AWS S3", re: /\\.s3(?:[.-][a-z0-9-]+)?\\.amazonaws\\.com\\.?$/i, sig: /NoSuchBucket/i },
  { name: "Heroku", re: /\\.(?:herokuapp|herokudns)\\.com\\.?$/i, sig: /No such app/i },
  { name: "Vercel", re: /(?:^|\\.)(?:vercel-dns\\.com|vercel\\.app)\\.?$/i, sig: /DEPLOYMENT_NOT_FOUND|deployment could not be found/i },
  { name: "Netlify", re: /\\.netlify\\.(?:app|com)\\.?$/i, sig: /Not Found - Request ID/i },
  { name: "Surge", re: /\\.surge\\.sh\\.?$/i, sig: /project not found/i },
];

export async function probeDomain(domain) {
  const cnames = await dns.resolveCname(domain).catch(() => []);
  const findings = [];
  for (const target of cnames) {
    const hit = TAKEOVER_PROVIDERS.find((p) => p.re.test(target));
    if (hit) {
      const ips = await dns.resolve4(target).catch(() => []);
      if (ips.length === 0) {
        findings.push({ ruleId: "ZG-01", severity: "CRITICAL", domain, target, provider: hit.name });
      }
    }
  }
  return { ok: true, domain, cnames, findings };
}

if (process.argv.includes("--sample")) {
  console.log(JSON.stringify({ ok: true, sample: true, providersMonitored: TAKEOVER_PROVIDERS.length }, null, 2));
}
`,
  },
  {
    name: "ct-monitor.mjs",
    content: `export async function fetchCtSubdomains(domain) {
  const resp = await fetch(\`https://crt.sh/?q=%25.\${encodeURIComponent(domain)}&output=json\`);
  if (!resp.ok) throw new Error(\`crt.sh HTTP \${resp.status}\`);
  const rows = await resp.json();
  const hosts = new Set();
  for (const row of rows) {
    for (const h of String(row.name_value || "").split(/\\s+/)) {
      if (h.endsWith(domain)) hosts.add(h.toLowerCase());
    }
  }
  return Array.from(hosts).sort();
}
`,
  },
  {
    name: "ci-zone-gate.mjs",
    content: `import fs from "node:fs";
import path from "node:path";

export function scanZoneText(text) {
  const issues = [];
  if (/\\+all|\\?all/i.test(text)) issues.push("ZG-04: Permissive SPF (+all/?all)");
  if (/v=DMARC1[^\\n]*p\\s*=\\s*none/i.test(text)) issues.push("ZG-03: DMARC p=none");
  if (/\\b10\\.\\d+\\.\\d+\\.\\d+|\\b192\\.168\\.\\d+\\.\\d+/.test(text)) issues.push("ZG-09: RFC1918 IP in public DNS");
  return issues;
}

const dir = process.argv[2];
if (dir && fs.existsSync(dir)) {
  const files = fs.readdirSync(dir).filter((f) => /\\.(?:tf|zone|txt)$/i.test(f));
  const findings = files.flatMap((f) => scanZoneText(fs.readFileSync(path.join(dir, f), "utf8")).map((i) => ({ file: f, issue: i })));
  console.log(JSON.stringify({ filesScanned: files.length, findings }, null, 2));
  if (findings.length > 0) process.exitCode = 1;
}
`,
  },
  {
    name: "hardened-dns-baseline.zone",
    content: `$TTL 300
@       IN  CAA     0 issue "letsencrypt.org"
@       IN  CAA     0 issuewild ";"
@       IN  CAA     0 iodef "mailto:security@example.com"
@       IN  TXT     "v=spf1 include:_spf.google.com -all"
_dmarc  IN  TXT     "v=DMARC1; p=reject; pct=100; adkim=s; aspf=s; rua=mailto:security@example.com"
`,
  },
  {
    name: "github-action-zoneguard.yml",
    content: `name: ZoneGuard Daily Subdomain Takeover Watchdog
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
      - run: node ci-zone-gate.mjs .
`,
  },
  {
    name: "terraform-caa-dmarc.tf",
    content: `resource "cloudflare_record" "dmarc" {
  zone_id = var.cf_zone_id
  name    = "_dmarc"
  type    = "TXT"
  value   = "v=DMARC1; p=reject; pct=100; adkim=s; aspf=s;"
  ttl     = 300
}
`,
  },
  {
    name: "self-test.mjs",
    content: `import assert from "node:assert/strict";
import { scanZoneText } from "./ci-zone-gate.mjs";
assert.ok(scanZoneText('TXT "v=spf1 +all"').length === 1);
assert.equal(scanZoneText('TXT "v=spf1 -all"').length, 0);
console.log("ZoneGuard MIT kit self-test passed");
`,
  },
];
