import { hostWithoutWww } from "@huglead/shared/utils";
import { createHash } from "node:crypto";

export interface PersonKeys {
  email: string;
  user: string;
}

const IPV6_GROUPS = 8;
const IPV6_NETWORK_GROUPS = 4;
const MAPPED_IPV4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i;
const IP_HOST = /^(?:\[.*\]|[\d.]+)$/;
const GMAIL_DOMAINS: ReadonlySet<string> = new Set(["gmail.com", "googlemail.com"]);
const SECOND_LEVEL = /^(?:ac|co|com|edu|gob|gov|gouv|ltd|me|ne|net|nom|or|org|plc)\.[a-z]{2}$/;
const DIRECTORY_HOSTS: ReadonlySet<string> = new Set([
  "apps.apple.com",
  "chromewebstore.google.com",
  "github.com",
  "gitlab.com",
  "play.google.com",
]);
const SHARED_HOSTS: ReadonlySet<string> = new Set([
  "blogspot.com",
  "bubbleapps.io",
  "carrd.co",
  "fly.dev",
  "framer.app",
  "framer.website",
  "github.io",
  "herokuapp.com",
  "lovable.app",
  "myshopify.com",
  "netlify.app",
  "notion.site",
  "onrender.com",
  "pages.dev",
  "replit.app",
  "softr.app",
  "vercel.app",
  "web.app",
  "webflow.io",
  "weebly.com",
  "wixsite.com",
  "wordpress.com",
  "workers.dev",
]);

export function hashOf(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function groupsOf(part: string): string[] {
  return part === "" ? [] : part.split(":").map((group) => Number.parseInt(group, 16).toString(16));
}

export function emailKey(email: string): string {
  const address = email.normalize("NFKC").trim().toLowerCase();
  const at = address.lastIndexOf("@");
  const domain = address.slice(at + 1);
  const [mailbox = ""] = address.slice(0, at).split("+");

  return hashOf(
    GMAIL_DOMAINS.has(domain) ? `${mailbox.replaceAll(".", "")}@gmail.com` : `${mailbox}@${domain}`,
  );
}

export function personKeys({ email, id }: { email: string; id: string }): PersonKeys {
  return { email: `email:${emailKey(email)}`, user: `user:${id}` };
}

export function websiteKey(website: string): string | null {
  const host = hostWithoutWww(new URL(website)).replace(/\.$/, "");

  if (DIRECTORY_HOSTS.has(host)) {
    return null;
  }

  if (IP_HOST.test(host)) {
    return host;
  }

  const labels = host.split(".");
  const lastTwo = labels.slice(-2).join(".");

  return SECOND_LEVEL.test(lastTwo) || SHARED_HOSTS.has(lastTwo)
    ? labels.slice(-3).join(".")
    : lastTwo;
}

export function networkKey(ipAddress: string): string {
  const mapped = MAPPED_IPV4.exec(ipAddress)?.[1];

  if (mapped !== undefined || !ipAddress.includes(":")) {
    return mapped ?? ipAddress;
  }

  const [start = "", end = ""] = ipAddress.split("::");
  const first = groupsOf(start);
  const last = groupsOf(end);
  const missing = Math.max(IPV6_GROUPS - first.length - last.length, 0);
  const groups = [...first, ...new Array<string>(missing).fill("0"), ...last];

  return groups.slice(0, IPV6_NETWORK_GROUPS).join(":");
}
