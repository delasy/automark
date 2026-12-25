export const templateVariables = [
  "first_name",
  "last_name",
  "company",
  "job_title",
  "sender_name",
] as const;

export type TemplateVariable = (typeof templateVariables)[number];
