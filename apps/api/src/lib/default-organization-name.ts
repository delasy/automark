import { organization } from "@huglead/shared/constants";
import { organizationNameSchema } from "@huglead/shared/validators";

const OWNER_SUFFIX = "'s organization";

const FALLBACK_ORGANIZATION_NAME = "My organization";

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
