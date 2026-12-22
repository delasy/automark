import { isPossibleTeamSlug } from "@automark/shared/validators";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { lookUpTeamMembership } from "./team-membership";

export async function withTeamSlug(teamSlug: string): Promise<void> {
  if (!isPossibleTeamSlug(teamSlug)) {
    notFound();
  }

  if ((await lookUpTeamMembership((await cookies()).toString(), teamSlug)) === "not-member") {
    notFound();
  }
}
