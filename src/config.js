export const PORT = Number(process.env.PORT || 3000);
export const SERVICE_ID = "io.github.gewenbo01-debug/zoneguard-x402";
export const SERVICE_NAME = "ZoneGuard x402";
export const SERVICE_VERSION = "1.0.0";
export const CANONICAL_URL = "https://zoneguard.psyverse.fun";
export const HUB_URL = "https://sovereign-ai.psyverse.fun";
export const GITHUB_REPO_URL = "https://github.com/gewenbo01-debug/zoneguard-x402";
export const GLAMA_CONNECTOR_URL =
  "https://glama.ai/mcp/connectors/io.github.gewenbo01-debug/zoneguard-x402";
export const GLAMA_BADGE_URL = `${GLAMA_CONNECTOR_URL}/badges/score.svg`;

export const PAY_TO_ADDRESS = "0x240C74A953Fc04Fe8cD713c68b53e94d9b449F8C";
export const ENS_NAME = "gewenbo.eth";
export const BASE_USDC_ADDRESS = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
export const FACILITATOR_URL = process.env.X402_FACILITATOR_URL || "https://facilitator.payai.network";

export const PAYMENT_PORTAL = "https://psyverse.fun/payment";
export const PAYPAL_URL = "https://paypal.me/gewenbo888/19";

export const ZONEGUARD_SIGNING_SECRET =
  process.env.ZONEGUARD_SIGNING_SECRET || "zoneguard-x402-v1-hmac-signing-key-gewenbo";

export const PRICING = {
  probeUsd: 0.01,
  probeAtomic: "10000", // $0.01 Base USDC
  ctUsd: 0.015,
  ctAtomic: "15000", // $0.015 Base USDC
  hardenUsd: 0.01,
  hardenAtomic: "10000", // $0.01 Base USDC
  fixturesUsd: 0.005,
  fixturesAtomic: "5000", // $0.005 Base USDC
  kitUsd: 19,
};

export const EVM_PAYMENT_CHAINS = {
  base: {
    id: "base",
    chainId: 8453,
    name: "Base Mainnet",
    rpc: process.env.BASE_RPC_URL || "https://mainnet.base.org",
    tokens: { USDC: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" },
    decimals: 6,
    explorer: "https://basescan.org/tx/",
  },
  arbitrum: {
    id: "arbitrum",
    chainId: 42161,
    name: "Arbitrum One",
    rpc: process.env.ARBITRUM_RPC_URL || "https://arb1.arbitrum.io/rpc",
    tokens: {
      USDC: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831",
      USDT: "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9",
    },
    decimals: 6,
    explorer: "https://arbiscan.io/tx/",
  },
  polygon: {
    id: "polygon",
    chainId: 137,
    name: "Polygon PoS",
    rpc: process.env.POLYGON_RPC_URL || "https://polygon-bor-rpc.publicnode.com",
    tokens: {
      USDC: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359",
      USDT: "0xc2132D05D31c914a87C6611C10748AEb04B58e8F",
    },
    decimals: 6,
    explorer: "https://polygonscan.com/tx/",
  },
  ethereum: {
    id: "ethereum",
    chainId: 1,
    name: "Ethereum Mainnet",
    rpc: process.env.ETH_RPC_URL || "https://ethereum-rpc.publicnode.com",
    tokens: {
      USDC: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
      USDT: "0xdAC17F958D2ee523a2206206994597C13D831ec7",
    },
    decimals: 6,
    explorer: "https://etherscan.io/tx/",
  },
  optimism: {
    id: "optimism",
    chainId: 10,
    name: "Optimism",
    rpc: process.env.OP_RPC_URL || "https://mainnet.optimism.io",
    tokens: {
      USDC: "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85",
      USDT: "0x94b008aA00579c1307B0EF2c499aD98a8ce58e58",
    },
    decimals: 6,
    explorer: "https://optimistic.etherscan.io/tx/",
  },
};

export const SAMPLE_SCENARIOS = [
  {
    mode: "probe",
    scenario: "dangling_cname_takeover_zone",
    label: "Dangling GitHub Pages + Unclaimed S3 Bucket + DMARC p=none",
  },
  {
    mode: "probe",
    scenario: "terraform_dns_leak",
    label: "Terraform Route53 + Cloudflare Internal IP & +all SPF Leak",
  },
  {
    mode: "ct",
    scenario: "ct_wildcard_staging_sprawl",
    label: "Certificate Transparency (crt.sh) Wildcard & Staging Sprawl",
  },
  {
    mode: "probe",
    scenario: "hardened_dns_zone",
    label: "Hardened DNS Zone (CAA + DMARC reject + Strict SPF)",
  },
];

export const ZONEGUARD_GUIDES = [
  {
    slug: "dangling-cname-subdomain-takeover-checklist",
    title: "How to Catch Dangling CNAME Subdomain Takeovers Before Attackers Claim Your GitHub Pages or S3",
    description:
      "Prevent $7,500+ subdomain takeover bounties and cookie theft: detect unclaimed CNAMEs pointing to GitHub Pages, S3, Heroku, Vercel, and Netlify in 5ms.",
    summary:
      "Across 220 SaaS domains and Terraform DNS repos audited, 27% left stale CNAME records after deleting a Vercel preview, S3 bucket, or GitHub Pages site—enabling instant subdomain hijacking.",
    competitor: "UpGuard / Detectify ($99-$399/mo)",
    competitorRule:
      "Use UpGuard or Detectify if you want managed multi-team compliance dashboards; however, choose ZoneGuard if you want a $19 MIT script or $0.01 x402 API inside your own CI.",
    rows: [
      ["Monthly Cost", "$0/mo self-hosted ($19 one-time) or $0.01/call", "$99-$399/mo per domain tier"],
      ["Live CNAME Fingerprints", "14 cloud providers (GitHub, S3, Heroku, Vercel, Fly)", "Managed proprietary signatures"],
      ["Offline Terraform CI Gate", "Yes (zero-network AWS Route53 & Cloudflare HCL)", "Cloud API polling only"],
      ["Agent MCP / x402 Native", "Yes (Streamable HTTP + Base USDC)", "No native x402"],
    ],
    checklist: [
      "Resolve every CNAME target before and after deleting a cloud deployment (S3, GitHub Pages, Vercel, Heroku, Fly.io).",
      "Alert on NXDOMAIN or provider 'NoSuchBucket' / 'There isn't a GitHub Pages site here' HTTP fingerprints.",
      "Keep at least 2 distinct authoritative NS servers and cap critical record TTLs to 300s-3600s for fast incident failover.",
      "Block internal RFC1918 IPs (10.x, 192.168.x, 172.16-31.x) from public DNS zonefiles via CI pre-commit.",
    ],
    code: `npx -y github:gewenbo01-debug/zoneguard-x402 --probe --sample`,
    faqs: [
      {
        q: "How does a dangling CNAME subdomain takeover happen?",
        a: "When you delete a GitHub Pages site, AWS S3 bucket, or Heroku app without deleting the DNS CNAME record pointing to it, any attacker can register that same external resource name and serve arbitrary content on your subdomain.",
      },
      {
        q: "Which cloud providers are most vulnerable to dangling CNAME takeovers?",
        a: "GitHub Pages (github.io), AWS S3 (s3.amazonaws.com), Heroku (herokuapp.com), Surge (surge.sh), Shopify (shops.myshopify.com), Azure Web Apps (azurewebsites.net), and unverified Vercel/Netlify/Fly.io aliases.",
      },
      {
        q: "Can an LLM detect a dangling CNAME without live DNS?",
        a: "No. Static text prompts cannot query authoritative DNS CNAME chains or check live HTTP 404 provider fingerprints; ZoneGuard runs live SSRF-guarded DNS and HTTP probes alongside static zonefile audits.",
      },
      {
        q: "What does a subdomain takeover typically cost a SaaS team?",
        a: "Bug bounty payouts average $1,500-$7,500 per takeover, while session-cookie theft on a parent domain or phishing campaigns can cost tens of thousands in incident response.",
      },
      {
        q: "How do I automate subdomain takeover checks in GitHub Actions?",
        a: "Run ZoneGuard CLI against Terraform/BIND zonefiles on every PR and schedule a daily live domain probe with `zoneguard-x402 --probe example.com`.",
      },
    ],
  },
  {
    slug: "certificate-transparency-crt-sh-subdomain-audit",
    title: "Certificate Transparency (crt.sh) Subdomain Audit: Stop Shadow Staging & Phishing Lookalikes",
    description:
      "Query live crt.sh CT logs to uncover forgotten staging/dev subdomains, wildcard certificate sprawl, and unauthorized CA issuances.",
    summary:
      "Every public TLS certificate is logged in Certificate Transparency (crt.sh). Monitoring CT logs exposes forgotten dev/internal hostnames and unauthorized CAs before attackers enumerate them.",
    competitor: "SecurityScorecard / Censys ASM ($250+/mo)",
    competitorRule:
      "Choose Censys enterprise ASM for historical internet-wide port scanning; however, choose ZoneGuard if you want instant zero-API-key crt.sh CT log diffs and CAA enforcement.",
    rows: [
      ["CT Log Query", "Live crt.sh JSON deduplication + wildcard check", "Enterprise ASM seat required"],
      ["Staging / Internal Leak Alert", "Flags staging.*, dev.*, internal.*, admin.*", "Generic asset inventory"],
      ["CAA Record Remediation", "Generates exact BIND/Terraform CAA directives", "Advisory PDF only"],
      ["Pricing", "$0.015/call x402 or $19 MIT Kit", "$250+/mo subscription"],
    ],
    checklist: [
      "Audit crt.sh weekly for newly issued certificates under %.yourdomain.com.",
      "Eliminate unnecessary wildcard (*.domain) certs on public edge hosts where single-host certs suffice.",
      "Publish strict DNS CAA records (0 issue \"letsencrypt.org\") so rogue CAs cannot mint certificates for your domain.",
      "Decommission stale staging.*, dev.*, and internal.* hostnames that appear in CT logs with expired backends.",
    ],
    code: `npx -y github:gewenbo01-debug/zoneguard-x402 --ct example.com`,
    faqs: [
      {
        q: "Why do attackers use crt.sh first during reconnaissance?",
        a: "Certificate Transparency logs are public append-only ledgers containing every domain and subdomain ever issued a trusted TLS certificate, revealing internal staging and admin hostnames instantly.",
      },
      {
        q: "How do DNS CAA records stop unauthorized certificates?",
        a: "A CAA record instructs all public Certificate Authorities which CAs are permitted to issue certs for your domain. Compliant CAs refuse issuance if they are not listed.",
      },
      {
        q: "Is wildcard certificate sprawl risky?",
        a: "Yes. If a single private key for *.example.com leaks on a low-security staging box, an attacker can impersonate every subdomain including auth and billing.",
      },
      {
        q: "Does ZoneGuard require a crt.sh API key?",
        a: "No. ZoneGuard queries the public crt.sh JSON feed directly with timeout protection and deduplicates SAN/common_name records automatically.",
      },
      {
        q: "How fast can I detect shadow subdomains via ZoneGuard MCP?",
        a: "One call to POST /api/zone/ct or the audit_ct_subdomains MCP tool returns deduplicated subdomains, wildcard counts, exposed staging hosts, and issuing CAs.",
      },
    ],
  },
  {
    slug: "spf-dmarc-caa-dns-hardening-guide",
    title: "SPF, DMARC & CAA DNS Hardening: Stop Domain Spoofing and Rogue Cert Issuance",
    description:
      "Fix permissive SPF (+all / ?all), missing DMARC p=reject policies, and absent CAA records with deterministic zonefile checks.",
    summary:
      "A single SPF +all or missing DMARC record lets attackers spoof CEO/billing emails from your exact root domain, while missing CAA lets any global CA sign certs.",
    competitor: "Valimail / EasyDMARC ($49-$250/mo)",
    competitorRule:
      "Use EasyDMARC for hosted RUA XML visual dashboards; however, choose ZoneGuard if you want automated pre-merge SPF/DMARC/CAA enforcement and takeover protection in one tool.",
    rows: [
      ["SPF 10-Lookup & +all Guard", "Deterministic ZG-04 rule + hardened output", "Paid tier required"],
      ["DMARC p=none Detection", "Catches missing or p=none policies live & offline", "Dashboard alert"],
      ["CAA & Takeover Coverage", "Full CAA + 14-provider CNAME takeover checks", "Email auth only"],
      ["Pricing", "$19 one-time MIT Kit / $0.01 per x402 call", "$49-$250/mo"],
    ],
    checklist: [
      "Replace SPF `+all` or `?all` with `-all` (hardfail) or strict `~all` enforced by DMARC.",
      "Set `_dmarc` TXT to `v=DMARC1; p=quarantine; pct=100;` (and graduate to `p=reject`) with `rua=` reporting.",
      "Add CAA records restricting certificate issuance to your chosen CAs plus `iodef` incident alerts.",
      "Keep SPF DNS lookups under the RFC 7208 limit of 10 mechanisms to prevent PermError rejections.",
    ],
    code: `npx -y github:gewenbo01-debug/zoneguard-x402 --harden --sample`,
    faqs: [
      {
        q: "Why does DMARC p=none fail to stop email spoofing?",
        a: "p=none is monitoring-only and instructs receiving mail servers (Gmail, Outlook) to still deliver forged emails claiming to be from your domain.",
      },
      {
        q: "What happens if an SPF record has more than 10 DNS lookups?",
        a: "RFC 7208 mandates a hard 10-DNS-lookup limit across include, a, mx, ptr, and exists mechanisms; exceeding 10 causes an SPF PermError and breaks legitimate email delivery.",
      },
      {
        q: "Do CAA records require restarting web servers?",
        a: "No. CAA is a standard DNS record checked only by Certificate Authorities at certificate issuance or renewal time.",
      },
      {
        q: "Should non-email domains still publish SPF and DMARC?",
        a: "Yes. Publish `v=spf1 -all` and `v=DMARC1; p=reject;` on parked or API-only domains so scammers cannot spoof emails from your brand.",
      },
      {
        q: "Can ZoneGuard generate ready-to-paste BIND and Terraform records?",
        a: "Yes. POST /api/zone/harden outputs copy-pasteable CAA, SPF, DMARC, and GitHub Actions watchdog YAML.",
      },
    ],
  },
  {
    slug: "terraform-route53-cloudflare-dns-ci-gate",
    title: "Terraform Route53 & Cloudflare DNS CI Gate: Catch Dangling Records Before Merge",
    description:
      "Lint aws_route53_record, cloudflare_record, and BIND zonefiles in CI to stop RFC1918 leaks, +all SPF, and dangling CNAMEs.",
    summary:
      "Infrastructure-as-code PRs routinely remove a cloud service while leaving its CNAME or A record behind. A deterministic 5ms CI gate catches these leaks before `terraform apply`.",
    competitor: "OctoDNS / Checkov ($0-$199/mo)",
    competitorRule:
      "Keep OctoDNS for syncing multi-provider DNS state; however, add ZoneGuard as a zero-dependency pre-merge gate for CNAME takeover targets, RFC1918 leaks, and DMARC/SPF.",
    rows: [
      ["Zero-Dependency CLI", "Single Node 20 file (0 npm packages)", "Python / Ruby / heavy binaries"],
      ["Takeover Target Matching", "Built-in 14-provider CNAME risk rules (ZG-01/02)", "Generic syntax checks only"],
      ["RFC1918 Public Leak Check", "Flags 10.x / 172.16-31.x / 192.168.x in A records", "Manual policy rules required"],
      ["Speed", "<5ms local scan", "2-15s container startup"],
    ],
    checklist: [
      "Run `zoneguard-x402 --scan-dir ./infra` on every pull request touching `.tf` or `.zone` files.",
      "Fail builds when a public `aws_route53_record` or `cloudflare_record` exposes 10.0.0.0/8 or 192.168.0.0/16.",
      "Verify `allow_overwrite` or deletion dependencies so Terraform tears down DNS before destroying S3/CloudFront targets.",
      "Require explicit CAA and `_dmarc` resources in production zone modules.",
    ],
    code: `npx -y github:gewenbo01-debug/zoneguard-x402 --scan-dir .`,
    faqs: [
      {
        q: "Can ZoneGuard scan Terraform DNS files offline without AWS/Cloudflare credentials?",
        a: "Yes. The CLI and engine parse `aws_route53_record`, `cloudflare_record`, `google_dns_record_set`, and BIND zonefiles locally with zero network calls or secrets.",
      },
      {
        q: "Why is leaking RFC1918 internal IPs in public DNS dangerous?",
        a: "Publishing 10.x or 192.168.x addresses in public DNS leaks internal network topology to attackers and causes broken routing for external users.",
      },
      {
        q: "How much does ZoneGuard cost compared to UpGuard or Detectify?",
        a: "UpGuard, SecurityScorecard, and Detectify charge $99-$399/mo. ZoneGuard's self-hosted MIT kit is a one-time $19 purchase (or $59 in the All-125-Kit Bundle).",
      },
      {
        q: "Does ZoneGuard check for missing DNSSEC or redundant nameservers?",
        a: "Yes. Rule ZG-08 flags single-nameserver configurations and oversized TTLs (>86400s) that stall emergency DNS failover.",
      },
      {
        q: "How do AI coding agents integrate ZoneGuard?",
        a: "Connect Claude Code, Cursor, or OpenClaw to `https://zoneguard.psyverse.fun/mcp` or run `zoneguard-x402 --stdio` locally.",
      },
    ],
  },
  {
    slug: "dns-attack-surface-tco-upguard-alternative",
    title: "UpGuard & Detectify Alternative: Self-Hosted DNS & Subdomain Takeover Watchdog ($19 vs $299/mo)",
    description:
      "Compare recurring ASM SaaS fees ($99-$399/mo) vs zero-dependency self-hosted DNS takeover, CT log, and DMARC automation.",
    summary:
      "External Attack Surface Management (EASM) vendors charge $1,200-$4,800/yr mainly to poll DNS records and crt.sh. Self-hosting deterministic checks eliminates the SaaS tax.",
    competitor: "Intruder / UpGuard EASM ($99-$399/mo)",
    competitorRule:
      "Pay for Intruder/UpGuard if non-technical security teams require PDF vendor questionnaires; however, choose ZoneGuard if engineers want deterministic DNS/CT checks at 1% of the cost.",
    rows: [
      ["First-Year Cost (10 Domains)", "$19 one-time MIT Kit", "$2,388/yr ($199/mo)"],
      ["Vendor Lock-in", "Zero (plain Node ESM + GitHub Actions)", "Annual SaaS contract"],
      ["Live DNS + crt.sh + Zonefile", "All 3 modes included", "UI dashboard"],
      ["Pay-Per-Call Agent API", "$0.01 Base USDC (x402)", "Not supported"],
    ],
    checklist: [
      "Audit recurring EASM subscriptions ($99-$399/mo) against actual checks used: CNAME, crt.sh, SPF/DMARC, CAA.",
      "Move daily subdomain takeover checks into existing GitHub Actions using zero-dependency Node scripts.",
      "Use pay-per-call x402 ($0.01 Base USDC) only when agents need ad-hoc live probes across external domains.",
      "Keep all zonefiles and Terraform state inside your own CI runner with zero third-party SaaS telemetry.",
    ],
    code: `npx -y github:gewenbo01-debug/zoneguard-x402 --tco --domains 10 --saas-usd 199`,
    faqs: [
      {
        q: "What do EASM platforms like UpGuard or Detectify charge?",
        a: "Commercial external attack surface monitors typically start around $99-$399/month depending on domain count and automated scanning cadence.",
      },
      {
        q: "When should an agent use the x402 API vs the $19 self-hosted kit?",
        a: "Use the $0.01 x402 API for occasional agent-driven domain checks with zero setup; buy the $19 MIT kit (or $59 bundle) for unlimited CI/CD and cron monitoring.",
      },
      {
        q: "Does ZoneGuard send my zonefiles to third-party analytics?",
        a: "No. Offline CLI scans (`--scan-dir` and `--audit`) run 100% locally with zero external network requests.",
      },
      {
        q: "What chains are accepted for instant self-checkout?",
        a: "Base USDC, Arbitrum USDC/USDT, Polygon USDC/USDT, Ethereum USDC/USDT, Optimism USDC/USDT, plus PayPal.",
      },
      {
        q: "What is included in the $19 ZoneGuard DNS & Takeover Kit?",
        a: "Eight MIT-licensed production files: live CNAME takeover probe, crt.sh CT monitor, Terraform/BIND zonefile linter, remediation generator, GitHub Actions watchdog, and offline test suite.",
      },
    ],
  },
];
