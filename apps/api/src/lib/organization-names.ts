import { organization } from "@huglead/shared/constants";
import { organizationNameSchema } from "@huglead/shared/validators";

const OWNER_SUFFIX = "'s organization";

const FALLBACK_ORGANIZATION_NAME = "My organization";

const COMPANY_SUFFIX = " organization";

const WWW_PREFIX = /\bwww\./gi;

const DOMAIN_ENDING = /(?<=[\p{L}\p{N}])(?:\.\p{L}{2,})+/gu;

export const STARTED_ORGANIZATION_NAME = "New organization";

const TRAILING_HALF_CHARACTER = /[\uD800-\uDBFF]$/u;

export function defaultOrganizationName(accountName: string): string {
  const owner = accountName
    .trim()
    .slice(0, organization.name.MAX_LENGTH - OWNER_SUFFIX.length)
    .replace(TRAILING_HALF_CHARACTER, "")
    .trimEnd();

  const parsed = organizationNameSchema.safeParse(`${owner}${OWNER_SUFFIX}`);

  return owner.length > 0 && parsed.success ? parsed.data : FALLBACK_ORGANIZATION_NAME;
}

export function organizationNameOf(companyName: string): string {
  const plain = companyName.replace(WWW_PREFIX, "").replace(DOMAIN_ENDING, "").trim();
  const candidates = [companyName, plain, `${plain}${COMPANY_SUFFIX}`];
  const usable = candidates.flatMap((name) => organizationNameSchema.safeParse(name).data ?? []);

  return usable[0] ?? FALLBACK_ORGANIZATION_NAME;
}
