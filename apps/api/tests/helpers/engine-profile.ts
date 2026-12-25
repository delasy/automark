import { prisma, type Product, repositories } from "@huglead/db";
import { httpStatus } from "@huglead/shared/constants";
import { randomUUID } from "node:crypto";
import { vi } from "vitest";
import * as z from "zod";
import { consumeEngineBatch } from "../../src/engine/consumer.js";
import type { JobHandlers } from "../../src/engine/handlers.js";
import type { EngineMessage, EngineMessageType } from "../../src/engine/messages.js";
import type { ToolOrganization } from "../../src/engine/tools/define-tool.js";
import { sentJobs } from "./cloudflare-workers.js";
import { batchOf, delivery, outcomes } from "./engine-batch.js";
import { answerFetch, routeFetch } from "./fetch-routes.js";
import { completion, CompletionRequestSchema, COMPLETIONS_URL } from "./openrouter.js";

export const SCRAPE_URL = "https://api.context.dev/v1/web/scrape";
export const BRAND_URL = "https://api.context.dev/v1/brand";

type AnswerInput = (input: unknown) => Promise<unknown>;
type ModelAnswer = AnswerInput | Record<string, unknown> | Response;

interface CustomerAnswers {
  ideas?: ModelAnswer;
  targets?: ModelAnswer;
  words?: ModelAnswer;
}

interface FakeBrand {
  name?: string;
  socials: Record<string, string>;
}

export type BrandAnswer = Record<string, string> | Response | (() => Promise<FakeBrand>);

const BrandRequestSchema = z.object({ type: z.literal("by_domain"), domain: z.string() });

const ProfileRequestSchema = CompletionRequestSchema.extend({
  response_format: z.object({
    json_schema: z.object({
      name: z.enum([
        "customer_targets",
        "customer_words",
        "keyword_ideas",
        "product_profile",
        "search_plan",
      ]),
    }),
  }),
});

export const acmePage = {
  url: "https://acme.example/",
  markdown: {
    requested: true,
    success: true,
    data: "# Acme\nAcme reminds late payers for small studios.",
  },
  metadata: { title: "Acme", description: "Invoices that chase themselves" },
};

export const acmeTemplates = {
  reply: {
    text: "{signal} sounds tiring. {offer}. Want to see it?",
    instructions: "Be brief and kind.",
  },
  direct: {
    text: "Hi {first_name}, {signal} sounds tiring. {offer}. Want to see it?",
    instructions: "Mention their studio.",
  },
  email: {
    text: "Hi {first_name},\n\n{signal} sounds tiring. {offer}.\n\nWant to see it?",
    instructions: "Subject: late invoices.",
  },
};

export const acmeProfile = {
  understood: true,
  name: "Acme",
  industry: "Software",
  description: "Acme reminds late payers for small design studios, so nobody has to chase money.",
  key_features: ["Automatic reminders", "Works with every invoice tool"],
  social_proof: ["Used by 500 studios"],
  offer: "Reminds late payers so you do not have to",
  ideal_customer: "Owners of small design studios who wait weeks for payment",
  voice: "Warm and direct",
  pain_points: ["clients pay late", "chasing invoices is awkward"],
  competitors: [{ name: "Rival", domain: "rival.example" }],
  templates: acmeTemplates,
};

export const acmePlan = {
  reddit: [
    { phrase: "clients never pay on time", kind: "complaining" },
    { phrase: "how do you chase invoices", kind: "asking" },
  ],
  x: [{ phrase: "still waiting for payment", kind: "describing" }],
  linkedin: [{ phrase: "late payments hurt studios", kind: "complaining" }],
  web: [{ phrase: "design studio raises funding", kind: "funding" }],
};

export const acmeTargets = {
  titles: ["Studio owner", "Creative director"],
  industries: ["Design"],
  places: ["Germany", "Europe"],
  company_types: ["Private company"],
  company_sizes: ["11-50", "1-10"],
};

export const acmeWords = {
  keywords: ["clients pay late", "invoice reminder tool"],
  suggestions: ["unpaid invoices", "chase a client for money"],
  exclusions: ["recruiting agency"],
};

export const acmeIdeas = {
  suggestions: ["waiting for payment", "client ignores my invoice"],
};

export function failedOutput(errorCode: string) {
  return {
    ...acmePage,
    markdown: { requested: true, success: false, data: null, error_code: errorCode },
  };
}

export function vendorFailure(status: number, errorCode: string): Response {
  return Response.json({ message: "refused", error_code: errorCode }, { status });
}

export function answerScrape(answer: unknown): Request[] {
  return answerFetch(SCRAPE_URL, () =>
    answer instanceof Response
      ? answer.clone()
      : Response.json(answer, { headers: { "X-Credits-Used": "1" } }),
  );
}

export function answerModel(
  profile: ModelAnswer,
  plan: ModelAnswer = acmePlan,
  { ideas = acmeIdeas, targets = acmeTargets, words = acmeWords }: CustomerAnswers = {},
): Request[] {
  const requests: Request[] = [];
  const answers = {
    customer_targets: targets,
    customer_words: words,
    keyword_ideas: ideas,
    product_profile: profile,
    search_plan: plan,
  };

  routeFetch(COMPLETIONS_URL, async (request) => {
    requests.push(request.clone());

    const { messages, response_format: format } = ProfileRequestSchema.parse(await request.json());
    const answer = answers[format.json_schema.name];
    const content =
      typeof answer === "function" ? await answer(JSON.parse(messages[1].content)) : answer;

    return content instanceof Response
      ? content.clone()
      : completion(content, { total_tokens: 900, cost: 0.1 });
  });

  return requests;
}

export function answerBrands(brands: Record<string, BrandAnswer>): string[] {
  const domains: string[] = [];

  routeFetch(BRAND_URL, async (request) => {
    const { domain } = BrandRequestSchema.parse(await request.json());
    const answer = brands[domain];
    domains.push(domain);

    if (answer === undefined) {
      return vendorFailure(httpStatus.NOT_FOUND, "WEBSITE_NOT_FOUND");
    }

    if (answer instanceof Response) {
      return answer.clone();
    }

    const brand = typeof answer === "function" ? await answer() : { socials: answer };

    return Response.json(
      { partial: false, brand: { domain, ...brand } },
      { headers: { "X-Credits-Used": "10" } },
    );
  });

  return domains;
}

export async function questionsIn(requests: readonly Request[]): Promise<string[]> {
  const bodies = await Promise.all(requests.map(async (request) => request.clone().json()));
  return bodies.map((body) => ProfileRequestSchema.parse(body).response_format.json_schema.name);
}

export async function modelInput(request: Request | undefined): Promise<unknown> {
  const { messages } = CompletionRequestSchema.parse(await request?.json());
  return JSON.parse(messages[1].content);
}

export async function storedProducts({ organizationId }: ToolOrganization) {
  return prisma.product.findMany({ where: { organizationId } });
}

export async function changeProducts(
  { organizationId }: ToolOrganization,
  data: Partial<Pick<Product, "name" | "offer" | "status" | "updatedAt" | "url">>,
): Promise<void> {
  await prisma.product.updateMany({ where: { organizationId }, data });
}

export function whileNextProductIsChanged(run: () => Promise<unknown>): void {
  const update = repositories.product.updateIfUnchanged.bind(repositories.product);
  vi.spyOn(repositories.product, "updateIfUnchanged").mockImplementationOnce(async (...input) => {
    await run();
    return update(...input);
  });
}

export async function deliverJobs(
  jobs: readonly EngineMessage[],
  handlers?: JobHandlers,
): Promise<unknown[]> {
  outcomes.clear();
  await consumeEngineBatch(batchOf(...jobs.map((job) => delivery(randomUUID(), job))), handlers);

  return [...outcomes.values()];
}

export function takeJobs(type: EngineMessageType): EngineMessage[] {
  const jobs = sentJobs.splice(0);
  sentJobs.push(...jobs.filter((job) => job.type !== type));

  return jobs.filter((job) => job.type === type);
}

export async function deliverBuildJobs(handlers?: JobHandlers): Promise<unknown[]> {
  return deliverJobs(takeJobs("profile.build"), handlers);
}
