import { productLimits } from "@huglead/shared/constants";
import type { CompanyMatchDto } from "@huglead/shared/dtos";
import { ownAccountSchemas } from "@huglead/shared/validators";
import { randomUUID } from "node:crypto";
import * as z from "zod";
import { previewConstants } from "../preview/constants.js";
import { usageRecorder } from "../usage.js";
import { tregClient } from "../vendors/treg.js";
import { OptionalTextSchema, usableItems } from "../vendors/vendor-answer.js";
import { cleanProfileText } from "./profile-text.js";

const ENDPOINT = "harvestapi.linkedin.company.search";
const FIRST_PAGE = 1;
const MAX_COST_USD = 0.004;
const MAX_FACT_LENGTH = 100;

const CompanySchema = z.object({
  universalName: z.string().min(1),
  name: OptionalTextSchema,
  linkedinUrl: OptionalTextSchema,
  industries: z
    .union([z.string(), z.array(z.string()).transform((industries) => industries.join(", "))])
    .nullable()
    .catch(null),
  location: z.object({ linkedinText: OptionalTextSchema }).nullable().catch(null),
});

type FoundCompany = z.infer<typeof CompanySchema>;

const CompaniesAnswerSchema = z
  .object({ elements: usableItems(CompanySchema) })
  .transform(({ elements }) => elements);

function toMatch(company: FoundCompany): CompanyMatchDto[] {
  const { industries, linkedinUrl, location, universalName } = company;
  const name = cleanProfileText(company.name ?? "", productLimits.name.MAX_LENGTH);
  const page = ownAccountSchemas.companyLinkedinUrl.safeParse(
    linkedinUrl ?? `https://linkedin.com/company/${universalName}`,
  );
  const facts = [industries, location?.linkedinText]
    .map((fact) => cleanProfileText(fact ?? "", MAX_FACT_LENGTH))
    .filter((fact) => fact !== "");

  return name === "" || !page.success
    ? []
    : [{ name, linkedinUrl: page.data, description: facts.join(" · ") || null }];
}

export async function searchCompanies(
  query: string,
  productId: string,
): Promise<CompanyMatchDto[]> {
  const treg = tregClient(
    { id: randomUUID(), nextRunAt: new Date() },
    usageRecorder({ productId }),
  );
  const companies = await treg.request({
    endpoint: ENDPOINT,
    method: "GET",
    params: { search: query, page: FIRST_PAGE },
    maxCostUsd: MAX_COST_USD,
    item: FIRST_PAGE,
    schema: CompaniesAnswerSchema,
    timeoutMs: previewConstants.setupTimeoutMs,
  });
  const matches = (companies ?? []).flatMap(toMatch);
  const pages = matches.map(({ linkedinUrl }) => linkedinUrl);

  return matches.filter(({ linkedinUrl }, index) => pages.indexOf(linkedinUrl) === index);
}
