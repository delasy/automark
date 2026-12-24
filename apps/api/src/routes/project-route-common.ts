import { ErrorResponseSchema } from "@huglead/shared/dtos";
import * as z from "zod";

export const ProjectIdParamsSchema = z.object({
  projectId: z.uuid(),
});

function errorResponse(description: string) {
  return {
    content: { "application/json": { schema: ErrorResponseSchema } },
    description,
  } as const;
}

export const invalidRequestResponse = errorResponse("Invalid request");

export const invalidProjectResponse = errorResponse(
  "Invalid request, or a website that is not public (`WEBSITE_NOT_PUBLIC`) or was not found " +
    "(`WEBSITE_NOT_FOUND`)",
);

export const teamRestrictedResponse = errorResponse(
  "The project's team has no active subscription, and the caller is not its owner",
);

export const adminOnlyResponse = errorResponse("Caller is not a team owner or admin");

export const ownerOnlyResponse = errorResponse("Caller is not the team owner");

export const projectNotFoundResponse = errorResponse(
  "Project not found or caller is not a member of its team",
);
