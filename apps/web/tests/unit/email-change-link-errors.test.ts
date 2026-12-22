import { describe, expect, it } from "vitest";
import {
  EMAIL_CHANGE_LINK_INVALID_MESSAGE,
  emailChangeLinkErrorMessages,
} from "../../src/lib/email-change-link-errors";

describe("emailChangeLinkErrorMessages", () => {
  it("explains each Better Auth email-change verification error, sharing the invalid-link copy", () => {
    expect(emailChangeLinkErrorMessages.INVALID_TOKEN).toBe(EMAIL_CHANGE_LINK_INVALID_MESSAGE);
    for (const code of ["INVALID_USER", "TOKEN_EXPIRED", "USER_NOT_FOUND"]) {
      expect(emailChangeLinkErrorMessages[code]).toMatch(/email link/);
    }
    expect(emailChangeLinkErrorMessages.UNKNOWN_CODE).toBeUndefined();
  });
});
