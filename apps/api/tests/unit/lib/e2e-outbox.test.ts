import { describe, expect, it } from "vitest";
import { listE2eEmails, recordE2eEmail } from "../../../src/lib/e2e-outbox.js";

describe("e2e outbox", () => {
  it("stamps each email with the time it was sent", () => {
    const before = Date.now();
    recordE2eEmail({ kind: "password-reset", to: "stamp@example.com", url: "https://app.test/r" });

    const [email] = listE2eEmails("stamp@example.com");

    expect(email).toMatchObject({
      kind: "password-reset",
      to: "stamp@example.com",
      url: "https://app.test/r",
    });
    expect(Date.parse(email?.sentAt ?? "")).toBeGreaterThanOrEqual(before);
  });

  it("keeps only the newest 500 emails", () => {
    recordE2eEmail({ kind: "password-reset", to: "evicted@example.com", url: null });
    for (let index = 0; index < 501; index += 1) {
      recordE2eEmail({
        kind: "magic-link",
        to: "cap@example.com",
        url: `https://app.test/${index}`,
      });
    }

    const kept = listE2eEmails("cap@example.com");

    expect(kept).toHaveLength(500);
    expect(kept[0]?.url).toBe("https://app.test/500");
    expect(kept[499]?.url).toBe("https://app.test/1");
    expect(listE2eEmails("evicted@example.com")).toEqual([]);
  });
});
