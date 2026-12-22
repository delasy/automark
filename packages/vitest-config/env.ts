import * as z from "zod";

const WHOLE_NUMBER_OR_EMPTY = /^(0*[1-9]\d*)?$/;

const WorkersEnvSchema = z.object({
  CI: z.string().optional(),
  TEST_MAX_WORKERS: z
    .string()
    .regex(WHOLE_NUMBER_OR_EMPTY, {
      error: (issue) =>
        `TEST_MAX_WORKERS must be a whole number of 1 or more, got "${String(issue.input)}".`,
    })
    .transform((value) => (value === "" ? undefined : Number(value)))
    .optional(),
});

export function workersEnv(): z.infer<typeof WorkersEnvSchema> {
  return WorkersEnvSchema.parse(process.env);
}
