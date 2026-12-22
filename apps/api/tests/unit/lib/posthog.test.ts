import { httpStatus, serverAnalyticsEvents } from "@automark/shared/constants";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import type { PosthogCapture, ResolvePosthogCapture } from "../../../src/lib/posthog.js";
import {
  resetCloudflareFakes,
  settleBackgroundWork,
  waitUntilPromises,
} from "../../helpers/cloudflare-workers.js";

interface PosthogEnv {
  POSTHOG_KEY: string | undefined;
}

type SignupCapture = PosthogCapture<typeof serverAnalyticsEvents.userSignedUp>;
type ResolveSignupCapture = ResolvePosthogCapture<typeof serverAnalyticsEvents.userSignedUp>;

const CaptureBodySchema = z.object({
  api_key: z.string(),
  event: z.string(),
  distinct_id: z.string(),
  uuid: z.string(),
  timestamp: z.string(),
  properties: z.record(z.string(), z.unknown()),
});

type CaptureBody = z.infer<typeof CaptureBodySchema>;

const POSTHOG_KEY = "phc_testProjectToken";
const CAPTURE_URL = "https://eu.i.posthog.com/i/v0/e/";
const USER_ID = "u_signup_1";
const USER_EMAIL = "new-user@example.com";
const EVENT_UUID = "0b9c2f1e-7a51-5d3c-8e4f-1a2b3c4d5e6f";
const CREATED_AT = new Date("2026-07-05T10:00:00.000Z");

const { mockCaptureException, envState } = vi.hoisted(() => {
  const state: PosthogEnv = { POSTHOG_KEY: undefined };

  return { mockCaptureException: vi.fn(), envState: state };
});

vi.mock("../../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../src/lib/error-reporting.js")>()),
  reportError: mockCaptureException,
}));

vi.mock("../../../src/env.js", () => ({ env: envState }));

const { capturePosthogEvent } = await import("../../../src/lib/posthog.js");

const fetchMock = vi.fn<typeof fetch>();

function signupCapture(): SignupCapture {
  return {
    distinctId: USER_ID,
    uuid: EVENT_UUID,
    timestamp: CREATED_AT,
    properties: {
      invited: false,
      method: "email",
      $set: { email: USER_EMAIL, name: "New User" },
    },
  };
}

function resolveTo(capture: SignupCapture | null): ResolveSignupCapture {
  return vi.fn<ResolveSignupCapture>(async () => capture);
}

function captureSignup(resolve: ResolveSignupCapture = resolveTo(signupCapture())): void {
  capturePosthogEvent(serverAnalyticsEvents.userSignedUp, resolve);
}

function sentInit(): RequestInit {
  const init = fetchMock.mock.calls[0]?.[1];

  if (init === undefined) {
    throw new Error("fetch was not called with an init");
  }

  return init;
}

function sentBody(): CaptureBody {
  const body = sentInit().body;

  if (typeof body !== "string") {
    throw new Error("the capture body was not a JSON string");
  }

  return CaptureBodySchema.parse(JSON.parse(body));
}

beforeEach(() => {
  vi.clearAllMocks();
  resetCloudflareFakes();
  envState.POSTHOG_KEY = POSTHOG_KEY;
  fetchMock.mockResolvedValue(new Response(null, { status: httpStatus.OK }));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("capturePosthogEvent while POSTHOG_KEY is unset", () => {
  it("sends nothing", async () => {
    envState.POSTHOG_KEY = undefined;

    captureSignup();
    await settleBackgroundWork();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("never runs the resolver, so no lookup or claim happens", () => {
    envState.POSTHOG_KEY = undefined;
    const resolve = resolveTo(signupCapture());

    captureSignup(resolve);

    expect(resolve).not.toHaveBeenCalled();
  });

  it("registers no background work", () => {
    envState.POSTHOG_KEY = undefined;

    captureSignup();

    expect(waitUntilPromises).toHaveLength(0);
  });
});

describe("capturePosthogEvent sending", () => {
  it("posts JSON to PostHog EU's capture endpoint", async () => {
    captureSignup();
    await settleBackgroundWork();

    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      CAPTURE_URL,
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
      }),
    );
  });

  it("sends the project key, event name, distinct id and event uuid", async () => {
    captureSignup();
    await settleBackgroundWork();

    expect(sentBody()).toMatchObject({
      api_key: POSTHOG_KEY,
      event: "user_signed_up",
      distinct_id: USER_ID,
      uuid: EVENT_UUID,
    });
  });

  it("stamps the event with when it happened rather than when it was sent", async () => {
    captureSignup();
    await settleBackgroundWork();

    expect(sentBody().timestamp).toBe("2026-07-05T10:00:00.000Z");
  });

  it("sends the event's properties with GeoIP disabled, so the Worker's IP never sets the person's location", async () => {
    captureSignup();
    await settleBackgroundWork();

    expect(sentBody().properties).toEqual({
      invited: false,
      method: "email",
      $set: { email: USER_EMAIL, name: "New User" },
      $geoip_disable: true,
    });
  });

  it("bounds the send with a five second timeout", async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, "timeout");

    captureSignup();
    await settleBackgroundWork();

    expect(timeoutSpy).toHaveBeenCalledExactlyOnceWith(5_000);
    expect(sentInit().signal).toBe(timeoutSpy.mock.results[0]?.value);
  });

  it("returns before the event is resolved or sent, leaving the work to waitUntil", async () => {
    const { promise, resolve: release } = Promise.withResolvers<SignupCapture>();

    captureSignup(() => promise);

    expect(waitUntilPromises).toHaveLength(1);
    expect(fetchMock).not.toHaveBeenCalled();

    release(signupCapture());
    await settleBackgroundWork();

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("sends nothing when the resolver decides there is no event", async () => {
    captureSignup(resolveTo(null));
    await settleBackgroundWork();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(mockCaptureException).not.toHaveBeenCalled();
  });

  it("reports nothing to error tracking when PostHog accepts the event", async () => {
    captureSignup();
    await settleBackgroundWork();

    expect(mockCaptureException).not.toHaveBeenCalled();
  });
});

describe("capturePosthogEvent failures", () => {
  it("reports a non-2xx answer to error tracking with the status", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: httpStatus.SERVICE_UNAVAILABLE }));

    captureSignup();
    await settleBackgroundWork();

    expect(mockCaptureException).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ message: "PostHog capture answered HTTP 503" }),
      { extra: { phase: "posthog_capture", event: "user_signed_up" } },
    );
  });

  it("reports a network error to error tracking", async () => {
    const networkError = new TypeError("fetch failed");
    fetchMock.mockRejectedValueOnce(networkError);

    captureSignup();
    await settleBackgroundWork();

    expect(mockCaptureException).toHaveBeenCalledExactlyOnceWith(networkError, {
      extra: { phase: "posthog_capture", event: "user_signed_up" },
    });
  });

  it("reports a timeout to error tracking", async () => {
    const timeout = new DOMException("The operation timed out.", "TimeoutError");
    fetchMock.mockRejectedValueOnce(timeout);

    captureSignup();
    await settleBackgroundWork();

    expect(mockCaptureException).toHaveBeenCalledExactlyOnceWith(timeout, {
      extra: { phase: "posthog_capture", event: "user_signed_up" },
    });
  });

  it("never retries a failed send", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(null, { status: httpStatus.INTERNAL_SERVER_ERROR }),
    );

    captureSignup();
    await settleBackgroundWork();

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports a resolver failure to error tracking and sends nothing", async () => {
    const lookupError = new Error("d1 unavailable");

    captureSignup(() => Promise.reject(lookupError));
    await settleBackgroundWork();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(mockCaptureException).toHaveBeenCalledExactlyOnceWith(lookupError, {
      extra: { phase: "posthog_capture", event: "user_signed_up" },
    });
  });

  it("keeps the user id and email out of what it reports to error tracking", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: httpStatus.BAD_REQUEST }));

    captureSignup();
    await settleBackgroundWork();

    const reported = JSON.stringify(mockCaptureException.mock.calls[0]?.[1]);
    expect(reported).not.toContain(USER_ID);
    expect(reported).not.toContain(USER_EMAIL);
  });

  it("never surfaces a failure to the caller", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));

    expect(() => captureSignup()).not.toThrow();
    await settleBackgroundWork();
  });
});
