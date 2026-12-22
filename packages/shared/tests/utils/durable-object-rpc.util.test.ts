import { afterEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import { httpStatus } from "../../src/constants/http-status.constant.js";
import { time } from "../../src/constants/time.constant.js";
import {
  callDurableObject,
  durableObjectAction,
  DurableObjectCallError,
  type DurableObjectFetchStub,
  durableObjectPayload,
  durableObjectReply,
  durableObjectUnknownAction,
  EmptyReplySchema,
} from "../../src/utils/durable-object-rpc.util.js";

const ValueSchema = z.object({ value: z.string() });

interface RecordedCall {
  init: RequestInit | undefined;
  url: string;
}

interface FakeStub {
  calls: RecordedCall[];
  stub: DurableObjectFetchStub;
}

function fakeStub(reply: () => unknown = () => ({})): FakeStub {
  const calls: RecordedCall[] = [];
  const stub: DurableObjectFetchStub = {
    async fetch(input, init) {
      calls.push({ init, url: String(input) });
      const body = reply();

      return body instanceof Response ? body : new Response(JSON.stringify(body));
    },
  };

  return { calls, stub };
}

describe("callDurableObject", () => {
  it("posts the payload as JSON to the action path and returns the parsed reply", async () => {
    const { calls, stub } = fakeStub(() => ({ value: "v" }));

    expect(await callDurableObject(stub, "read", { a: 1 }, ValueSchema)).toEqual({ value: "v" });

    expect(calls[0]?.url).toBe("https://durable-object.invalid/read");
    expect(calls[0]?.init?.method).toBe("POST");
    expect(calls[0]?.init?.headers).toEqual({ "content-type": "application/json" });
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({ a: 1 });
  });

  it("posts an empty object when the payload is nullish", async () => {
    const { calls, stub } = fakeStub(() => ({ value: "v" }));

    await callDurableObject(stub, "read", undefined, ValueSchema);

    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({});
  });

  it("throws a DurableObjectCallError naming the action on a non-2xx reply", async () => {
    const { stub } = fakeStub(
      () => new Response("no", { status: httpStatus.INTERNAL_SERVER_ERROR }),
    );

    await expect(callDurableObject(stub, "read", {}, ValueSchema)).rejects.toThrow(
      'Durable Object action "read" failed with status 500',
    );
  });

  it("throws when the reply does not match the caller's schema", async () => {
    const { stub } = fakeStub(() => ({ nope: true }));

    await expect(callDurableObject(stub, "read", {}, ValueSchema)).rejects.toBeInstanceOf(
      DurableObjectCallError,
    );
  });

  it("accepts any object for the empty reply schema", async () => {
    const { stub } = fakeStub();

    expect(await callDurableObject(stub, "release", {}, EmptyReplySchema)).toEqual({});
  });

  it("sends no abort signal when no timeout is given", async () => {
    const { calls, stub } = fakeStub();

    await callDurableObject(stub, "release", {}, EmptyReplySchema);

    expect(calls[0]?.init?.signal).toBeUndefined();
  });

  describe("with a timeout", () => {
    const TIMEOUT_MS = time.TEN_SECONDS;

    afterEach(() => {
      vi.restoreAllMocks();
      vi.useRealTimers();
    });

    function fakeTimeoutSignals(): void {
      vi.useFakeTimers();
      vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
        const controller = new AbortController();

        setTimeout(() => {
          controller.abort(new DOMException("The operation timed out.", "TimeoutError"));
        }, ms);

        return controller.signal;
      });
    }

    function hungStub(): FakeStub {
      const calls: RecordedCall[] = [];
      const stub: DurableObjectFetchStub = {
        async fetch(input, init) {
          calls.push({ init, url: String(input) });

          return new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => {
              reject(init.signal?.reason);
            });
          });
        },
      };

      return { calls, stub };
    }

    it("gives up on an object that hasn't answered once the timeout passes", async () => {
      fakeTimeoutSignals();
      const { calls, stub } = hungStub();
      let settled = false;
      const call = callDurableObject(stub, "run/abort", {}, EmptyReplySchema, TIMEOUT_MS).finally(
        () => {
          settled = true;
        },
      );
      const outcome = expect(call).rejects.toMatchObject({ name: "TimeoutError" });

      await vi.advanceTimersByTimeAsync(TIMEOUT_MS - 1);

      expect(calls[0]?.init?.signal?.aborted).toBe(false);
      expect(settled).toBe(false);

      await vi.advanceTimersByTimeAsync(1);

      await outcome;
      expect(calls[0]?.init?.signal?.aborted).toBe(true);
    });

    it("returns the reply of an object that answers in time", async () => {
      fakeTimeoutSignals();
      const { calls, stub } = fakeStub(() => ({ value: "v" }));

      expect(await callDurableObject(stub, "read", {}, ValueSchema, TIMEOUT_MS)).toEqual({
        value: "v",
      });
      expect(calls[0]?.init?.signal).toBeInstanceOf(AbortSignal);
    });
  });
});

describe("durableObjectAction", () => {
  it("reads the action from the request path, origin ignored", () => {
    const request = new Request("https://durable-object.invalid/schedule/arm", { method: "POST" });

    expect(durableObjectAction(request)).toBe("schedule/arm");
  });
});

describe("durableObjectReply", () => {
  it("serializes the body as JSON with a 200", async () => {
    const res = durableObjectReply({ ok: true });

    expect(res.status).toBe(httpStatus.OK);
    expect(res.headers.get("content-type")).toBe("application/json");
    expect(await res.json()).toEqual({ ok: true });
  });

  it("serializes a nullish body as an empty object", async () => {
    expect(await durableObjectReply(null).json()).toEqual({});
  });
});

describe("durableObjectUnknownAction", () => {
  it("answers 404 naming the action", async () => {
    const res = durableObjectUnknownAction("nonsense");

    expect(res.status).toBe(httpStatus.NOT_FOUND);
    expect(await res.json()).toEqual({ action: "nonsense", error: "unknown_action" });
  });
});

describe("durableObjectPayload", () => {
  it("returns the parsed body", async () => {
    const request = new Request("https://durable-object.invalid/read", {
      body: JSON.stringify({ value: "v" }),
      method: "POST",
    });

    expect(await durableObjectPayload(request, ValueSchema)).toEqual({ value: "v" });
  });

  it("throws a DurableObjectCallError naming the action for an invalid body", async () => {
    const request = new Request("https://durable-object.invalid/read", {
      body: JSON.stringify({ value: 1 }),
      method: "POST",
    });

    await expect(durableObjectPayload(request, ValueSchema)).rejects.toThrow(
      'Durable Object action "read" received an invalid payload',
    );
  });
});
