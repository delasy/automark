import { isReservedTeamSlug } from "@huglead/shared/constants";
import type { SlugUnavailableReason } from "@huglead/shared/dtos";
import { teamSlugSchema } from "@huglead/shared/validators";

export interface SlugAvailability {
  available: boolean;
  reason?: SlugUnavailableReason;
}

export async function slugAvailability(
  slug: string,
  isTaken: (slug: string) => Promise<boolean>,
): Promise<SlugAvailability> {
  const parsed = teamSlugSchema.safeParse(slug);

  if (!parsed.success) {
    return { available: false, reason: "invalid" };
  }

  if (isReservedTeamSlug(parsed.data)) {
    return { available: false, reason: "reserved" };
  }

  return (await isTaken(parsed.data)) ? { available: false, reason: "taken" } : { available: true };
}
