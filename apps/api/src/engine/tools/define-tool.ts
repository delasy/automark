import type { OrganizationRole } from "@huglead/db";
import * as z from "zod";
import {
  leastRoleFor,
  mayDo,
  type OrganizationAction,
} from "../../services/organization-actions.js";

export interface ToolOrganization {
  organizationId: string;
  role: OrganizationRole;
  userId: string;
}

export interface ToolHints {
  readOnly: boolean;
  destructive: boolean;
}

export interface ToolResult {
  next_step: string;
  [field: string]: unknown;
}

const NAMED_ORGANIZATION = {
  organization: z
    .string()
    .optional()
    .describe(
      "The slug of the organization this call is about. Needed only when the account has several; an answer that asks which one lists them.",
    ),
};

const FOR_ADMINS = "Only an owner or admin of the organization can use it.";
const ADMIN_NEEDED =
  "Nothing was done, because this needs an owner or admin of the organization, and this account is only a member of it. Do not try again. Tell the founder that an owner or admin has to do it, or has to make this account an admin in Huglead's settings, under Members.";

export interface ToolDefinition<TInput extends z.ZodObject> {
  action: OrganizationAction | null;
  name: string;
  title: string;
  description: string;
  input: TInput;
  hints: ToolHints;
  sameForEveryOrganization?: boolean;
  handler: (organization: ToolOrganization, input: z.output<TInput>) => Promise<ToolResult>;
}

export interface Tool extends Omit<ToolDefinition<z.ZodObject>, "handler"> {
  call: (organization: ToolOrganization, input: unknown) => Promise<ToolResult>;
}

type ToolErrorCode = "invalid_input" | "not_allowed" | "not_found";

export class ToolError extends Error {
  public readonly code: ToolErrorCode;

  public constructor(code: ToolErrorCode, message: string) {
    super(message);
    this.name = "ToolError";
    this.code = code;
  }
}

export function parseToolInput<TInput extends z.ZodObject>(
  schema: TInput,
  input: unknown,
): z.output<TInput> {
  const parsed = schema.safeParse(input);

  if (!parsed.success) {
    throw new ToolError("invalid_input", z.prettifyError(parsed.error));
  }

  return parsed.data;
}

function assertMayUse(action: OrganizationAction | null, role: OrganizationRole): void {
  if (action !== null && !mayDo(action, role)) {
    throw new ToolError("not_allowed", ADMIN_NEEDED);
  }
}

export function defineTool<TInput extends z.ZodObject>({
  handler,
  ...definition
}: ToolDefinition<TInput>): Tool {
  const { action, description, input: ownInput } = definition;
  const needsAdmin = action !== null && leastRoleFor(action) !== "member";

  return {
    ...definition,
    description: needsAdmin ? `${description} ${FOR_ADMINS}` : description,
    input: ownInput.safeExtend(NAMED_ORGANIZATION),
    call: async (organization, input) => {
      assertMayUse(action, organization.role);
      return handler(organization, parseToolInput(ownInput, input));
    },
  };
}
