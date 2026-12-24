import * as z from "zod";

export interface ToolTeam {
  teamId: string;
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

export interface ToolDefinition<TInput extends z.ZodObject> {
  name: string;
  title: string;
  description: string;
  input: TInput;
  hints: ToolHints;
  requiresPlan: boolean;
  handler: (team: ToolTeam, input: z.output<TInput>) => Promise<ToolResult>;
}

export interface Tool extends Omit<ToolDefinition<z.ZodObject>, "handler"> {
  call: (team: ToolTeam, input: unknown) => Promise<ToolResult>;
}

type ToolErrorCode = "invalid_input" | "not_found";

// The assistant reads the message, so it never holds another team's data or a received value.
export class ToolError extends Error {
  public readonly code: ToolErrorCode;

  public constructor(code: ToolErrorCode, message: string) {
    super(message);
    this.name = "ToolError";
    this.code = code;
  }
}

export function defineTool<TInput extends z.ZodObject>({
  handler,
  ...definition
}: ToolDefinition<TInput>): Tool {
  return {
    ...definition,
    call: async (team, input) => {
      const parsed = definition.input.safeParse(input);

      if (!parsed.success) {
        throw new ToolError("invalid_input", z.prettifyError(parsed.error));
      }

      return handler(team, parsed.data);
    },
  };
}
