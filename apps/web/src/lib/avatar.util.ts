import type { AvatarMediaType } from "@automark/shared/constants";
import { avatarLimits, isAvatarMediaType } from "@automark/shared/constants";
import { formatBytes } from "@automark/shared/utils";

export const avatarAcceptAttribute = "image/png,image/jpeg,image/webp";

export interface AvatarValidationError {
  reason: string;
}

export interface ValidAvatarFile {
  file: File;
  mediaType: AvatarMediaType;
}

export function validateAvatarFile(file: File): AvatarValidationError | ValidAvatarFile {
  if (!isAvatarMediaType(file.type)) {
    return { reason: "Use a PNG, JPG, or WEBP image" };
  }

  if (file.size > avatarLimits.MAX_BYTES) {
    return { reason: `Image is too large (max ${formatBytes(avatarLimits.MAX_BYTES)})` };
  }

  return { file, mediaType: file.type };
}

export function isAvatarValidationError(
  result: AvatarValidationError | ValidAvatarFile,
): result is AvatarValidationError {
  return "reason" in result;
}
