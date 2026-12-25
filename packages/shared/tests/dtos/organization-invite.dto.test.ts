import type { OrganizationInviteWithInviter } from "@huglead/db";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  INVITE_RESEND_THROTTLE_MS,
  toOrganizationInviteDto,
} from "../../src/dtos/organization-invite.dto.js";

const sentAtMs = fc.integer({
  min: Date.parse("2000-01-01T00:00:00.000Z"),
  max: Date.parse("2100-01-01T00:00:00.000Z"),
});
const offsetFromResendableMs = fc.oneof(
  fc.constant(0),
  fc.integer({ min: -2 * INVITE_RESEND_THROTTLE_MS, max: 2 * INVITE_RESEND_THROTTLE_MS }),
);

function makeInvite(lastSentAt: Date): OrganizationInviteWithInviter {
  return {
    id: "33333333-3333-4333-8333-333333333333",
    organizationId: "22222222-2222-4222-8222-222222222222",
    email: "bob@example.com",
    role: "member",
    token: "tok-1",
    invitedById: "u_1",
    createdAt: new Date("2000-01-01T00:00:00.000Z"),
    updatedAt: lastSentAt,
    lastSentAt,
    expiresAt: new Date("2100-01-08T00:00:00.000Z"),
    acceptedAt: null,
    invitedBy: { id: "u_1", name: "Alice" },
  };
}

describe("toOrganizationInviteDto", () => {
  it("makes an invite resendable from one throttle window after its last send, and not before", () => {
    fc.assert(
      fc.property(sentAtMs, offsetFromResendableMs, (sentAt, offset) => {
        const resendableAt = sentAt + INVITE_RESEND_THROTTLE_MS;
        const dto = toOrganizationInviteDto(
          makeInvite(new Date(sentAt)),
          new Date(resendableAt + offset),
        );

        expect(dto.resendableAt).toBe(new Date(resendableAt).toISOString());
        expect(dto.canResend).toBe(offset >= 0);
      }),
    );
  });
});
