import { type Product, repositories, type SignalQuery } from "@huglead/db";
import { confirmedAccounts } from "@huglead/shared/utils";
import { isSameSearch, type QueryDescription } from "../fingerprint.js";
import { liveOf } from "./searches.js";

const OWN_SPEC_TYPES = [
  "own_posts",
  "own_mentions",
  "own_followers",
  "own_page_followers",
] as const;

type OwnSpecType = (typeof OWN_SPEC_TYPES)[number];
export type OwnSpec<T extends OwnSpecType = OwnSpecType> = Extract<
  SignalQuery["spec"],
  { type: T }
>;

type AccountOwner = Pick<Product, "id" | "ownAccounts">;

export function isOwnSearch({ spec }: Pick<QueryDescription, "spec">): boolean {
  return OWN_SPEC_TYPES.some((type) => type === spec.type);
}

export function ownSearches({ id: productId, ownAccounts }: AccountOwner): QueryDescription[] {
  const { companyLinkedinUrl, companyXHandle, personalLinkedinUrl, personalXHandle } =
    confirmedAccounts(ownAccounts);
  const companyPages = [companyLinkedinUrl].filter((page) => page !== null);
  const pages = [...companyPages, personalLinkedinUrl].filter((page) => page !== null);
  const handles = [companyXHandle, personalXHandle]
    .filter((handle) => handle !== null)
    .map((handle) => handle.toLowerCase());

  return [
    ...pages.map((linkedinUrl): QueryDescription => ({
      kind: "engaging_own",
      source: "linkedin",
      spec: { type: "own_posts", productId, linkedinUrl },
    })),
    ...companyPages.map((linkedinUrl): QueryDescription => ({
      kind: "engaging_own",
      source: "linkedin",
      spec: { type: "own_page_followers", productId, linkedinUrl },
    })),
    ...[...new Set(handles)].flatMap((xHandle) =>
      (["own_mentions", "own_followers"] as const).map((type): QueryDescription => ({
        kind: "engaging_own",
        source: "x",
        spec: { type, productId, xHandle },
      })),
    ),
  ];
}

export async function dropRemovedAccounts(product: Product): Promise<void> {
  const { id: productId } = product;
  const wanted = ownSearches(product);
  const live = liveOf(await repositories.productQuery.listByProductId(productId));

  for (const { query, queryId } of live) {
    if (isOwnSearch(query) && !wanted.some((search) => isSameSearch(search, query))) {
      await repositories.productQuery.drop({ now: new Date(), productId, queryId });
    }
  }
}
