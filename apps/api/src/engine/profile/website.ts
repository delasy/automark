import type { Product } from "@huglead/db";
import { derivedUuid } from "../../lib/idempotency.js";
import { hostWithoutWww } from "../web-url.js";

export interface TeamWebsite {
  name: string;
  productId: string;
  url: string;
}

export function teamWebsite(teamId: string, url: URL): TeamWebsite {
  const name = hostWithoutWww(url);
  const port = url.port === "" ? "" : `:${url.port}`;
  const path = url.pathname.replace(/(?<!\/)\/+$/, "");

  return {
    name,
    productId: derivedUuid(`product:${teamId}`, `${name}${port}${path}`),
    url: `https://${url.host}${path}`,
  };
}

export function storedWebsite({
  teamId,
  url,
}: Pick<Product, "teamId" | "url">): TeamWebsite | null {
  return url === null ? null : teamWebsite(teamId, new URL(url));
}
