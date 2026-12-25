import { createClient } from "@huglead/rpc";
import { errors, httpStatus } from "@huglead/shared/constants";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  ApiError,
  getErrorMessage,
  isMissing,
  REQUEST_ID_HEADER,
  unwrapJson,
} from "../../src/lib/api-response";

const status = fc.integer({ min: 400, max: 599 });
const errorCodes = Object.values(errors);
const message = fc
  .string({ minLength: 1 })
  .filter((text) => !errorCodes.some((code) => code === text));

function answeredBy(response: Response) {
  return () =>
    createClient("https://api.huglead.com", {
      fetch: () => Promise.resolve(response),
    }).api.organizations.$get();
}

describe("ApiError request id", () => {
  const requestId = fc.stringMatching(/^[\w=-]{1,255}$/);

  it("keeps the failed response's X-Request-Id, envelope or not", async () => {
    await fc.assert(
      fc.asyncProperty(requestId, status, fc.boolean(), async (id, code, envelope) => {
        const body = envelope ? { message: "FORBIDDEN" } : "not an envelope";
        const response = new Response(JSON.stringify(body), {
          headers: { [REQUEST_ID_HEADER]: id },
          status: code,
        });

        await expect(unwrapJson(answeredBy(response), "fallback")).rejects.toMatchObject({
          name: "ApiError",
          requestId: id,
          status: code,
        });
      }),
    );
  });

  it("has no request id when the failed response carries none", async () => {
    const response = new Response(null, { status: httpStatus.INTERNAL_SERVER_ERROR });

    await expect(unwrapJson(answeredBy(response), "fallback")).rejects.toMatchObject({
      requestId: null,
    });
  });
});

describe("getErrorMessage", () => {
  it("shows the API's message for an API error no status message covers", () => {
    fc.assert(
      fc.property(message, status, fc.string(), (text, code, fallback) => {
        expect(getErrorMessage(new ApiError(text, code), fallback)).toBe(text);
      }),
    );
  });

  it.each(errorCodes)("shows the caller's fallback, never the code %s", (code) => {
    const err = new ApiError(code, httpStatus.TOO_MANY_REQUESTS);

    expect(getErrorMessage(err, "Couldn't save. Try again.")).toBe("Couldn't save. Try again.");
  });

  it("shows the caller's message for the API error's status over the API's message", () => {
    fc.assert(
      fc.property(message, status, message, fc.string(), (text, code, override, fallback) => {
        expect(getErrorMessage(new ApiError(text, code), fallback, { [code]: override })).toBe(
          override,
        );
      }),
    );
  });

  it("shows the API's message when the caller's status messages cover only other statuses", () => {
    fc.assert(
      fc.property(message, status, message, fc.string(), (text, code, override, fallback) => {
        expect(getErrorMessage(new ApiError(text, code), fallback, { [code + 1]: override })).toBe(
          text,
        );
      }),
    );
  });

  it("shows the caller's fallback, not the browser's wording, for a dropped connection", () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.constant("Failed to fetch"), message),
        fc.string(),
        (text, fallback) => {
          expect(getErrorMessage(new TypeError(text), fallback)).toBe(fallback);
        },
      ),
    );
  });

  it("shows the caller's fallback for an aborted request", () => {
    fc.assert(
      fc.property(message, fc.string(), (text, fallback) => {
        expect(getErrorMessage(new DOMException(text, "AbortError"), fallback)).toBe(fallback);
      }),
    );
  });

  it("shows a plain error's own message", () => {
    fc.assert(
      fc.property(message, fc.string(), (text, fallback) => {
        expect(getErrorMessage(new Error(text), fallback)).toBe(text);
      }),
    );
  });

  it("shows the caller's fallback for a thrown value that is not an error", () => {
    expect(getErrorMessage("boom", "Something went wrong")).toBe("Something went wrong");
  });
});

describe("isMissing", () => {
  it("is true only for an answer that says there is nothing at this address", () => {
    const answers = [httpStatus.NOT_FOUND, httpStatus.BAD_REQUEST, httpStatus.BAD_GATEWAY];

    expect(answers.map((status) => isMissing(new ApiError("", status)))).toEqual([
      true,
      true,
      false,
    ]);
    expect(isMissing(new Error("offline"))).toBe(false);
  });
});

describe("unwrap helpers", () => {
  it("returns a successful response's JSON body", async () => {
    await fc.assert(
      fc.asyncProperty(fc.jsonValue(), async (body) => {
        const response = Response.json(body);

        await expect(unwrapJson(answeredBy(response), "fallback")).resolves.toEqual(
          JSON.parse(JSON.stringify(body)),
        );
      }),
    );
  });

  it("throws the API's envelope message and details for a failed JSON call", async () => {
    const details = [{ field: "name", message: "Name is taken" }];
    const response = Response.json(
      { details, message: "Invalid input", success: false },
      { status: httpStatus.BAD_REQUEST },
    );

    await expect(unwrapJson(answeredBy(response), "fallback")).rejects.toMatchObject({
      details,
      message: "Invalid input",
      status: httpStatus.BAD_REQUEST,
    });
  });

  it("throws the caller's fallback when the failed body is not an envelope", async () => {
    const response = new Response("upstream down", { status: httpStatus.BAD_GATEWAY });

    await expect(unwrapJson(answeredBy(response), "fallback")).rejects.toMatchObject({
      details: undefined,
      message: "fallback",
      status: httpStatus.BAD_GATEWAY,
    });
  });
});
