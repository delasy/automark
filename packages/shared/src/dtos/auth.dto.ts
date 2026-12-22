import * as z from "zod";

export const LoginMethodSchema = z.enum(["password", "magic_link_sent", "no_account"]);

export type LoginMethod = z.infer<typeof LoginMethodSchema>;

export const LoginMethodResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    method: LoginMethodSchema,
  }),
});

export type LoginMethodResponse = z.infer<typeof LoginMethodResponseSchema>;

const E2eEmailKindSchema = z.enum([
  "email-verification",
  "change-email-confirmation",
  "change-email-verification",
  "email-changed",
  "password-reset",
  "magic-link",
  "password-changed",
  "factory-version-approved",
  "factory-version-rejected",
]);

export type E2eEmailKind = z.infer<typeof E2eEmailKindSchema>;

const E2eEmailSchema = z.object({
  kind: E2eEmailKindSchema,
  to: z.string(),
  url: z.string().nullable(),
  sentAt: z.iso.datetime(),
});

export type E2eEmail = z.infer<typeof E2eEmailSchema>;

export const E2eEmailListResponseSchema = z.object({
  success: z.literal(true),
  data: z.array(E2eEmailSchema),
});

export type E2eEmailListResponse = z.infer<typeof E2eEmailListResponseSchema>;
