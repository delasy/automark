import { team } from "@huglead/shared/constants";
import { teamNameSchema } from "@huglead/shared/validators";

const OWNER_SUFFIX = "'s team";

const FALLBACK_TEAM_NAME = "My team";

const TRAILING_HALF_CHARACTER = /[\uD800-\uDBFF]$/u;

export function defaultTeamName(accountName: string): string {
  const owner = accountName
    .trim()
    .slice(0, team.name.MAX_LENGTH - OWNER_SUFFIX.length)
    .replace(TRAILING_HALF_CHARACTER, "")
    .trimEnd();

  const parsed = teamNameSchema.safeParse(`${owner}${OWNER_SUFFIX}`);

  return owner.length > 0 && parsed.success ? parsed.data : FALLBACK_TEAM_NAME;
}
