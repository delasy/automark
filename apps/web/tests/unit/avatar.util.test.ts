import { avatarLimits } from "@automark/shared/constants";
import { describe, expect, it } from "vitest";
import { isAvatarValidationError, validateAvatarFile } from "../../src/lib/avatar.util";

function fileOf(type: string, size: number): File {
  return new File([new Uint8Array(size)], "avatar", { type });
}

describe("validateAvatarFile", () => {
  it("accepts a PNG, JPG or WEBP within the size limit", () => {
    for (const type of ["image/png", "image/jpeg", "image/webp"]) {
      const file = fileOf(type, avatarLimits.MAX_BYTES);
      const result = validateAvatarFile(file);

      expect(isAvatarValidationError(result)).toBe(false);
      expect(result).toEqual({ file, mediaType: type });
    }
  });

  it("refuses another image type", () => {
    const result = validateAvatarFile(fileOf("image/gif", 10));

    expect(isAvatarValidationError(result)).toBe(true);
    expect(result).toEqual({ reason: "Use a PNG, JPG, or WEBP image" });
  });

  it("refuses an image over the size limit, naming the limit", () => {
    expect(validateAvatarFile(fileOf("image/png", avatarLimits.MAX_BYTES + 1))).toEqual({
      reason: "Image is too large (max 5.0 MB)",
    });
  });
});
