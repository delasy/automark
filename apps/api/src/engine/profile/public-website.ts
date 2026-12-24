import { assertPublicUrl, assertPublicUrlWithDns } from "../../lib/web/ssrf.js";

export type WebsiteRefusal = "not_found" | "not_public";

type PublicWebsite = { ok: true; url: URL } | { ok: false; refusal: WebsiteRefusal };

export async function publicWebsite(
  website: string,
  hasDescription: boolean,
): Promise<PublicWebsite> {
  const address = website.includes("://") ? website : `https://${website}`;
  const parsed = assertPublicUrl(address);
  const resolved = await assertPublicUrlWithDns(address);

  if (!parsed.ok || (!resolved.ok && resolved.kind === "blocked")) {
    return { ok: false, refusal: "not_public" };
  }

  return resolved.ok || hasDescription
    ? { ok: true, url: parsed.url }
    : { ok: false, refusal: "not_found" };
}
