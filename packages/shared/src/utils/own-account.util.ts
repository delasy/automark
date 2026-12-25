import * as z from "zod";
import { hostWithoutWww } from "./host-name.util.js";

const LINKEDIN_HOST = "linkedin.com";
const LINKEDIN_PATH = /^\/(company|in)\/([^/]+)/i;
const LINKEDIN_MEMBER_ID = /^AC[ow]AA/;
const X_HOSTS: ReadonlySet<string> = new Set(["x.com", "twitter.com", "mobile.twitter.com"]);
const X_HANDLE = /^\w{1,15}$/;
const PUBLIC_HOST_END = /\.(?!(?:internal|local|localhost)$)(?:[a-z]{2,}|xn--[a-z\d-]+)$/;
export const xOwnPages: ReadonlySet<string> = new Set([
  "explore",
  "hashtag",
  "home",
  "i",
  "intent",
  "login",
  "search",
  "share",
  "signup",
]);

type LinkedinPage = "company" | "in";

function parseAddress(text: string): URL | null {
  return URL.parse(text.includes("://") ? text : `https://${text}`);
}

export function publicHostName(text: string): string | null {
  const host = hostWithoutWww({ hostname: text.trim().toLowerCase() });
  return z.regexes.hostname.test(host) && PUBLIC_HOST_END.test(host) ? host : null;
}

function linkedinUrl(text: string, page: LinkedinPage): string | null {
  const url = parseAddress(text.trim());

  if (url === null) {
    return null;
  }

  const host = hostWithoutWww(url);
  const isLinkedin = host === LINKEDIN_HOST || host.endsWith(`.${LINKEDIN_HOST}`);
  const [, kind, name] = LINKEDIN_PATH.exec(url.pathname) ?? [];

  if (!isLinkedin || name === undefined || kind?.toLowerCase() !== page) {
    return null;
  }

  return `https://${LINKEDIN_HOST}/${page}/${LINKEDIN_MEMBER_ID.test(name) ? name : name.toLowerCase()}`;
}

export function linkedinCompanyUrl(text: string): string | null {
  return linkedinUrl(text, "company");
}

export function linkedinProfileUrl(text: string): string | null {
  return linkedinUrl(text, "in");
}

export function xHandle(text: string): string | null {
  const typed = text.trim().replace(/^@/, "");
  const url = X_HANDLE.test(typed) ? null : parseAddress(typed);
  const [, page = ""] =
    url !== null && X_HOSTS.has(hostWithoutWww(url)) ? url.pathname.split("/") : [];
  const handle = url === null ? typed : page.replace(/^@/, "");

  return X_HANDLE.test(handle) && !xOwnPages.has(handle.toLowerCase()) ? handle : null;
}
