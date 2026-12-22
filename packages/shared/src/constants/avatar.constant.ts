export const avatarAllowedMediaTypes = ["image/png", "image/jpeg", "image/webp"] as const;

export type AvatarMediaType = (typeof avatarAllowedMediaTypes)[number];

export const avatarMediaTypeExtensions: Record<AvatarMediaType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export const avatarLimits = {
  MAX_BYTES: 5 * 1024 * 1024,
  SIGNED_PUT_TTL_SECONDS: 600,
} as const;

const avatarMediaTypeSet: ReadonlySet<string> = new Set(avatarAllowedMediaTypes);

export function isAvatarMediaType(mediaType: string): mediaType is AvatarMediaType {
  return avatarMediaTypeSet.has(mediaType);
}
