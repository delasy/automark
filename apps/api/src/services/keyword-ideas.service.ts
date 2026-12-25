import { isOnboarding, type Product, repositories } from "@huglead/db";
import { productLimits } from "@huglead/shared/constants";
import { hasCustomer } from "../engine/profile/has-customer.js";
import { withoutRepeats } from "../engine/profile/search-phrase.js";
import { askVendor, findSetup, type SetupRefusal, type SetupRequest } from "./setup-request.js";

export interface KeywordIdeasServiceDeps {
  writeKeywordIdeas: (product: Product) => Promise<string[]>;
}

export type KeywordIdeasOutcome =
  | { added: number; product: Product; status: "found" }
  | SetupRefusal<"limit_reached" | "not_allowed" | "not_ready" | "unavailable">;

const UPDATE_TRIES = 10;

function isReady(product: Product): boolean {
  const isDescribed = product.status !== "building" && product.status !== "needs_description";
  return isDescribed && (!isOnboarding(product) || hasCustomer(product));
}

function roomFor({ keywordSuggestions }: Product): number {
  return Math.max(productLimits.keywordSuggestions.MAX_ITEMS - keywordSuggestions.length, 0);
}

function isSameCompany(left: Product, right: Product): boolean {
  return left.url === right.url && left.description === right.description;
}

export class KeywordIdeasService {
  public constructor(private readonly deps: KeywordIdeasServiceDeps) {}

  public async suggest(request: SetupRequest): Promise<KeywordIdeasOutcome> {
    const setup = await findSetup(request);

    if (setup === null) {
      return { reason: "not_allowed", status: "refused" };
    }

    const { product } = setup;

    if (!isReady(product)) {
      return { reason: "not_ready", status: "refused" };
    }

    if (roomFor(product) === 0) {
      return { added: 0, product, status: "found" };
    }

    const outcome = await askVendor(request, setup, {
      ask: () => this.deps.writeKeywordIdeas(product),
      name: "keywordIdeas",
      secrets: ["OPENROUTER_API_KEY"],
    });

    return outcome.status === "refused" ? outcome : this.store(product, outcome.answer);
  }

  private async store(asked: Product, ideas: readonly string[]): Promise<KeywordIdeasOutcome> {
    const { organizationId } = asked;
    let product: Product | null = asked;

    for (let attempt = 0; attempt < UPDATE_TRIES; attempt += 1) {
      if (product === null || !isReady(product) || !isSameCompany(product, asked)) {
        return { reason: "not_ready", status: "refused" };
      }

      const { keywords, keywordSuggestions } = product;
      const added = withoutRepeats(ideas, [...keywords, ...keywordSuggestions]).slice(
        0,
        roomFor(product),
      );

      if (added.length === 0) {
        return { added: 0, product, status: "found" };
      }

      const updated = await repositories.product.updateIfUnchanged(product, {
        keywordSuggestions: [...keywordSuggestions, ...added],
      });

      if (updated !== null) {
        return { added: added.length, product: updated, status: "found" };
      }

      product = await repositories.product.findByOrganizationId(organizationId);
    }

    throw new Error(`The product of organization ${organizationId} kept changing`);
  }
}
