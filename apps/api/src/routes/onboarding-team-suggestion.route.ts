import { httpStatus, time } from "@automark/shared/constants";
import { TeamSuggestionResponseSchema } from "@automark/shared/dtos";
import { teamService } from "../services/index.js";
import type { AppEnv, RouteHandler } from "./route-common.js";
import { createRoute, requireUser, userLimiter } from "./route-common.js";

export const onboardingTeamSuggestionRoute = createRoute({
  method: "get",
  path: "/api/onboarding/team-suggestion",
  middleware: [userLimiter(time.ONE_SECOND * 5, 30)],
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: TeamSuggestionResponseSchema } },
      description:
        "A team name and free slug from the caller's email domain; empty strings for a " +
        "free-mail or ISP domain, or when no slug variant is free",
    },
  },
});

export const onboardingTeamSuggestionHandler: RouteHandler<
  typeof onboardingTeamSuggestionRoute,
  AppEnv
> = async (c) => {
  const user = requireUser(c);
  const suggestion = await teamService.suggestForEmail(user.email);

  return c.json({ success: true as const, data: suggestion }, httpStatus.OK);
};
