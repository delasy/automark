import type { Product } from "@huglead/db";
import { derivedUuid } from "../../lib/idempotency.js";
import { hostWithoutWww } from "../web-url.js";

export interface OrganizationWebsite {
  name: string;
  productId: string;
  url: string;
}

type WebsiteOwner = Pick<Product, "organizationId" | "url">;

export function organizationWebsite(organizationId: string, url: URL): OrganizationWebsite {
  const name = hostWithoutWww(url);
  const port = url.port === "" ? "" : `:${url.port}`;
  const path = url.pathname.replace(/(?<!\/)\/+$/, "");

  return {
    name,
    productId: derivedUuid(`product:${organizationId}`, `${name}${port}${path}`),
    url: `https://${url.host}${path}`,
  };
}

export function storedWebsite({ organizationId, url }: WebsiteOwner): OrganizationWebsite | null {
  return url === null ? null : organizationWebsite(organizationId, new URL(url));
}

export function findByWebsite<T extends WebsiteOwner>(
  products: readonly T[],
  { productId }: OrganizationWebsite,
): T | undefined {
  return products.find((product) => storedWebsite(product)?.productId === productId);
}

export function isNamedAfterHost({
  name,
  ...owner
}: Pick<Product, "name"> & WebsiteOwner): boolean {
  return storedWebsite(owner)?.name === name;
}
