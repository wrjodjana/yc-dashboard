import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";

const MAX_BYTES = 2_000_000;
const MAX_REDIRECTS = 4;
const TIMEOUT = 10_000;
const MAX_SITE_TEXT = 8_000;
const MAX_LAUNCH_TEXT = 3_000;
const MAX_LINKS = 25;

export type Page = { url: string; html: string };
export type ReadPage = (url: string) => Promise<Page>;

const internal = new BlockList();
for (const [net, prefix] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3]] as const) internal.addSubnet(net, prefix, "ipv4");
for (const [net, prefix] of [["::", 96], ["64:ff9b::", 96], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]] as const) internal.addSubnet(net, prefix, "ipv6");

export function isPublicAddress(address: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1];
  const ip = mapped ?? address;
  const version = isIP(ip);
  if (!version || /^::ffff:/i.test(ip)) return false;
  return !internal.check(ip, version === 4 ? "ipv4" : "ipv6");
}

const publicLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (error, found) => {
    const addresses = error ? [] : (found as LookupAddress[]).filter((a) => isPublicAddress(a.address));
    const first = addresses[0];
    if (!first) callback(error ?? new Error(`${hostname} has no public address`), "", 4);
    else if (options.all) (callback as unknown as (e: null, a: LookupAddress[]) => void)(null, addresses);
    else callback(null, first.address, first.family);
  });
};

function request(url: URL, signal: AbortSignal): Promise<{ redirect: string } | { html: string }> {
  if (!["http:", "https:"].includes(url.protocol) || url.port || isIP(url.hostname.replace(/^\[|\]$/g, ""))) return Promise.reject(new Error(`Refused address ${url.href}`));
  return new Promise((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    const req = client.get(url, { lookup: publicLookup, signal, headers: { "user-agent": "Mozilla/5.0 (compatible; YCGroupsReader/1.0)", accept: "text/html,text/plain;q=0.9", "accept-encoding": "identity" } }, (res) => {
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400 && res.headers.location) {
        res.destroy();
        resolve({ redirect: res.headers.location });
        return;
      }
      if (status !== 200 || !/^text\/(html|plain)/.test(res.headers["content-type"] ?? "")) {
        res.destroy();
        reject(new Error(`${url.href} answered ${status} ${res.headers["content-type"] ?? ""}`));
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      const finish = () => resolve({ html: Buffer.concat(chunks).toString("utf8") });
      res.on("data", (chunk: Buffer) => {
        chunks.push(chunk);
        size += chunk.length;
        if (size > MAX_BYTES) {
          finish();
          res.destroy();
        }
      });
      res.on("end", finish);
      res.on("error", reject);
    });
    req.on("error", reject);
  });
}

export const readPage: ReadPage = async (start) => {
  const signal = AbortSignal.timeout(TIMEOUT);
  let url = new URL(start);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const result = await request(url, signal);
    if ("html" in result) return { url: url.href, html: result.html };
    url = new URL(result.redirect, url);
  }
  throw new Error(`${start} redirects too many times`);
};

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "-", mdash: "-", hellip: "...", rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', copy: "(c)" };

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] !== "#") return ENTITIES[code.toLowerCase()] ?? whole;
    const point = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : Number(code.slice(1));
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : "";
  });
}

const attribute = (tag: string, name: string) => {
  const found = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(tag);
  return found ? decodeEntities(found[1] ?? found[2] ?? "") : "";
};

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}\n[cut here]` : text);

export function siteText({ url, html }: Page): { title: string; text: string } {
  const title = decodeEntities(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "").trim();
  const metas = html.match(/<meta\b[^>]*>/gi) ?? [];
  const description = metas.filter((m) => /(?:name|property)\s*=\s*["'](?:og:)?description["']/i.test(m)).map((m) => attribute(m, "content"))[0] ?? "";
  const body = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|svg|noscript|template|head|iframe)\b[\s\S]*?<\/\1\s*>/gi, " ");
  const text = decodeEntities(
    body
      .replace(/<(?:br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/header|\/footer|\/article)\b[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line, i, all) => line && line !== all[i - 1])
    .join("\n");
  const host = new URL(url).host;
  const paths = new Set<string>();
  for (const tag of body.match(/<a\b[^>]*>/gi) ?? []) {
    const href = attribute(tag, "href");
    if (!href || !URL.canParse(href, url)) continue;
    const link = new URL(href, url);
    if (link.host === host && link.pathname !== "/" && !/\.\w{2,4}$/.test(link.pathname)) paths.add(link.pathname);
  }
  return {
    title: title || host,
    text: [
      title && `Title: ${title}`,
      description && `Description: ${description}`,
      clip(text, MAX_SITE_TEXT) || "The page has no readable text. It may need JavaScript.",
      paths.size > 0 && `Other pages on this site: ${[...paths].slice(0, MAX_LINKS).join(" ")}`,
    ]
      .filter(Boolean)
      .join("\n"),
  };
}

type YcFounder = { full_name?: string; title?: string; founder_bio?: string; linkedin_url?: string; twitter_url?: string; is_active?: boolean };
type YcProps = {
  company?: { name?: string; year_founded?: number; team_size?: number; linkedin_url?: string; twitter_url?: string; github_url?: string; cb_url?: string; founders?: YcFounder[]; primary_group_partner?: { full_name?: string } };
  jobPostings?: { title?: string; location?: string; salaryRange?: string }[];
  newsItems?: { title?: string; url?: string; date?: string }[];
  launches?: { title?: string; tagline?: string; body?: string; created_at?: string; url?: string }[];
};

export function ycProfileText(html: string): string | null {
  const raw = /\sdata-page="([^"]+)"/.exec(html)?.[1];
  if (!raw) return null;
  let props: YcProps;
  try {
    props = (JSON.parse(decodeEntities(raw)) as { props: YcProps }).props;
  } catch {
    return null;
  }
  const c = props.company;
  if (!c) return null;
  const links = [c.linkedin_url && `LinkedIn ${c.linkedin_url}`, c.twitter_url && `X ${c.twitter_url}`, c.github_url && `GitHub ${c.github_url}`, c.cb_url && `Crunchbase ${c.cb_url}`].filter(Boolean);
  const founders = (c.founders ?? []).map((f) =>
    [`- ${f.full_name}${f.title ? `, ${f.title}` : ""}${f.is_active === false ? " (no longer active)" : ""}`, f.founder_bio?.trim(), [f.linkedin_url, f.twitter_url].filter(Boolean).join(" ")].filter(Boolean).join("\n  "),
  );
  const jobs = (props.jobPostings ?? []).slice(0, 12).map((j) => `- ${[j.title, j.location, j.salaryRange].filter(Boolean).join(", ")}`);
  const news = (props.newsItems ?? []).slice(0, 12).map((n) => `- ${[n.date, n.title, n.url].filter(Boolean).join(" | ")}`);
  const launches = (props.launches ?? []).slice(0, 3).map((l) => `- ${l.created_at?.slice(0, 10) ?? ""} ${l.title ?? ""}: ${l.tagline ?? ""}\n${clip(l.body ?? "", MAX_LAUNCH_TEXT)}`);
  return [
    `Company: ${c.name ?? ""}`,
    c.year_founded && `Founded: ${c.year_founded}`,
    c.team_size && `Team size: ${c.team_size}`,
    c.primary_group_partner?.full_name && `YC partner: ${c.primary_group_partner.full_name}`,
    links.length > 0 && `Links: ${links.join("; ")}`,
    founders.length ? `Founders:\n${founders.join("\n")}` : "Founders: not listed",
    news.length ? `News listed by YC:\n${news.join("\n")}` : "News listed by YC: none",
    jobs.length > 0 && `Open jobs:\n${jobs.join("\n")}`,
    launches.length > 0 && `Launch posts:\n${launches.join("\n")}`,
  ]
    .filter(Boolean)
    .join("\n");
}
