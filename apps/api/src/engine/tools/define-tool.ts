import * as z from "zod";

export interface ToolOrganization {
  organizationId: string;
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

export interface ToolDefinition<TInput extends z.ZodObject> {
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

type ToolErrorCode = "invalid_input" | "not_found";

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

export function defineTool<TInput extends z.ZodObject>({
  handler,
  ...definition
}: ToolDefinition<TInput>): Tool {
  return {
    ...definition,
    input: definition.input.safeExtend(NAMED_ORGANIZATION),
    call: async (organization, input) =>
      handler(organization, parseToolInput(definition.input, input)),
  };
}
