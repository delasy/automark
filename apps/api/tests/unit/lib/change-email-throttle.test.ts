import { beforeEach, describe, expect, it, vi } from "vitest";
import { changeEmailSend } from "../../../src/constants/rate-limiter.constant.js";
import type { ChangeEmailSendThrottle } from "../../../src/lib/change-email-throttle.js";
import {
  durableObjectCalls,
  resetCloudflareFakes,
  respondWith,
} from "../../helpers/cloudflare-workers.js";

const { envState } = vi.hoisted(() => ({ envState: { E2E: false } }));

vi.mock("../../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../src/lib/error-reporting.js")>()),
  reportError: vi.fn(),
}));

vi.mock("../../../src/env.js", () => ({ env: envState }));

const { changeEmailConfirmationThrottle, changeEmailVerificationThrottle } =
  await import("../../../src/lib/change-email-throttle.js");

const USER_ID = "u_1";

function fakeBucketsOfDefaultCapacity(): void {
  const taken = new Map<string, number>();

  respondWith("RATE_LIMITER", "token-bucket", (call) => {
    const count = taken.get(call.name) ?? 0;
    taken.set(call.name, count + 1);
    return { allowed: count < changeEmailSend.CAPACITY };
  });
}

async function acquireTimes(
  throttle: ChangeEmailSendThrottle,
  userId: string,
  times: number,
): Promise<boolean[]> {
  const results: boolean[] = [];

  for (let attempt = 0; attempt < times; attempt += 1) {
    results.push(await throttle.tryAcquire(userId));
  }

  return results;
}

beforeEach(() => {
  vi.clearAllMocks();
  resetCloudflareFakes();
  envState.E2E = false;
});

describe("ChangeEmailSendThrottle", () => {
  it("allows the send without touching the limiter when running in E2E mode", async () => {
    envState.E2E = true;

    expect(await changeEmailConfirmationThrottle.tryAcquire(USER_ID)).toBe(true);
    expect(await changeEmailVerificationThrottle.tryAcquire(USER_ID)).toBe(true);
    expect(durableObjectCalls).toHaveLength(0);
  });

  it("keeps sending for another account once one account's bucket is empty", async () => {
    const emptied = new Set<string>();
    respondWith("RATE_LIMITER", "token-bucket", (call) => {
      const allowed = !emptied.has(call.name);
      emptied.add(call.name);
      return { allowed };
    });

    expect(await changeEmailConfirmationThrottle.tryAcquire(USER_ID)).toBe(true);
    expect(await changeEmailConfirmationThrottle.tryAcquire(USER_ID)).toBe(false);
    expect(await changeEmailConfirmationThrottle.tryAcquire("u_2")).toBe(true);
  });

  it("still sends the new-address link of every approval an account got in the window, from a bucket of its own", async () => {
    fakeBucketsOfDefaultCapacity();

    const approvals = await acquireTimes(
      changeEmailConfirmationThrottle,
      USER_ID,
      changeEmailSend.CAPACITY + 1,
    );
    const sentApprovals = approvals.filter(Boolean).length;
    const links = await acquireTimes(changeEmailVerificationThrottle, USER_ID, sentApprovals);

    expect(approvals.at(-1)).toBe(false);
    expect(sentApprovals).toBeGreaterThan(0);
    expect(links).not.toContain(false);
  });
});
