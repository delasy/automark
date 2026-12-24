import * as z from "zod";
import { avatarAllowedMediaTypes, avatarLimits } from "../constants/avatar.constant.js";
import { safeReturnPath } from "../utils/return-path.util.js";
import { filenameSchema } from "./filename.validator.js";
import { refineSafeName } from "./safe-name.validator.js";

export const PROFILE_NAME_MAX_LENGTH = 100;
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

export const UpdateProfileNameBodySchema = z.object({
  name: refineSafeName(
    z.string().trim().min(1, "Name is required").max(PROFILE_NAME_MAX_LENGTH, "Name is too long"),
  ),
});

export type UpdateProfileNameBody = z.infer<typeof UpdateProfileNameBodySchema>;

export const ChangeEmailBodySchema = z.object({
  newEmail: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email").max(254)),
});

export type ChangeEmailBody = z.infer<typeof ChangeEmailBodySchema>;

interface PasswordConfirmationInput {
  newPassword: string;
  confirmPassword: string;
}

const passwordConfirmationShape = {
  newPassword: z
    .string()
    .min(PASSWORD_MIN_LENGTH, `At least ${PASSWORD_MIN_LENGTH} characters`)
    .max(PASSWORD_MAX_LENGTH, "Password is too long"),
  confirmPassword: z.string().min(1, "Confirm your new password"),
};

const passwordsMatch = (data: PasswordConfirmationInput): boolean =>
  data.newPassword === data.confirmPassword;

const passwordMismatchError = {
  error: "Passwords don't match",
  path: ["confirmPassword"],
};

export const ChangePasswordBodySchema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required"),
    ...passwordConfirmationShape,
  })
  .refine(passwordsMatch, passwordMismatchError);

export type ChangePasswordBody = z.infer<typeof ChangePasswordBodySchema>;

export const SetPasswordBodySchema = z
  .object(passwordConfirmationShape)
  .refine(passwordsMatch, passwordMismatchError);

export type SetPasswordBody = z.infer<typeof SetPasswordBodySchema>;

const ReturnPathSchema = z
  .string()
  .refine((value) => safeReturnPath(value) !== null, "Must be a path on this site");

export const LoginMethodBodySchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email").max(254)),
  returnPath: ReturnPathSchema.optional(),
});

export type LoginMethodBody = z.infer<typeof LoginMethodBodySchema>;

export const ResetPasswordBodySchema = z
  .object({
    password: z
      .string()
      .min(PASSWORD_MIN_LENGTH, `At least ${PASSWORD_MIN_LENGTH} characters`)
      .max(PASSWORD_MAX_LENGTH, "Password is too long"),
    confirm: z.string(),
  })
  .refine((data) => data.password === data.confirm, {
    error: "Passwords don't match",
    path: ["confirm"],
  });

export type ResetPasswordBody = z.infer<typeof ResetPasswordBodySchema>;

export const AvatarPresignBodySchema = z.object({
  filename: filenameSchema,
  mediaType: z.enum(avatarAllowedMediaTypes),
  sizeBytes: z.number().int().positive().max(avatarLimits.MAX_BYTES),
});

export type AvatarPresignBody = z.infer<typeof AvatarPresignBodySchema>;

export const AvatarConfirmBodySchema = z.object({
  publicUrl: z.url().max(2048),
});

export type AvatarConfirmBody = z.infer<typeof AvatarConfirmBodySchema>;
