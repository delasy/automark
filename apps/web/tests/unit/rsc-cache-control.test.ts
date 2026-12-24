import { httpStatus } from "@huglead/shared/constants";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { withRscCacheControl } from "../../src/lib/rsc-cache-control";

type HeaderEntry = [name: string, value: string];

const NO_STORE = "private, no-cache, no-store, max-age=0, must-revalidate";
const PAGE_CACHE_CONTROL = "s-maxage=300, stale-while-revalidate=2591700";
const RSC_REQUEST: HeaderEntry[] = [["rsc", "1"]];
const HTML: HeaderEntry[] = [["content-type", "text/html; charset=utf-8"]];
const RSC_PAYLOAD: HeaderEntry[] = [["content-type", "text/x-component"]];

const content = fc.oneof(
  fc.record({
    body: fc.uint8Array(),
    status: fc.constantFrom(httpStatus.OK, httpStatus.NOT_FOUND, httpStatus.INTERNAL_SERVER_ERROR),
  }),
  fc.record({
    body: fc.constant(null),
    status: fc.constantFrom(httpStatus.OK, httpStatus.NO_CONTENT, httpStatus.NOT_MODIFIED),
  }),
);
const otherHeaders = fc.array(
  fc.tuple(
    fc.constantFrom("etag", "set-cookie", "vary", "x-nextjs-cache"),
    fc.stringMatching(/^[\w=;/-]{1,20}$/),
  ),
  { maxLength: 6 },
);

function pageRequest(headers: HeaderEntry[]): Request {
  return new Request("https://huglead.com/pricing", { headers });
}

function headersExceptCacheControl(response: Response): HeaderEntry[] {
  return [...response.headers].filter(([name]) => name !== "cache-control");
}

describe("withRscCacheControl", () => {
  it("keeps browsers from storing the answer to an RSC request, whatever its content type", () => {
    const response = new Response("page", {
      headers: [...HTML, ["cache-control", PAGE_CACHE_CONTROL]],
    });

    expect(
      withRscCacheControl(pageRequest(RSC_REQUEST), response).headers.get("cache-control"),
    ).toBe(NO_STORE);
  });

  it("keeps browsers from storing an RSC payload when the request has no rsc header", () => {
    const response = new Response("payload", {
      headers: [...RSC_PAYLOAD, ["cache-control", PAGE_CACHE_CONTROL]],
    });

    expect(withRscCacheControl(pageRequest([]), response).headers.get("cache-control")).toBe(
      NO_STORE,
    );
  });

  it("keeps the status, body and every other header of an RSC response, with or without a body", async () => {
    await fc.assert(
      fc.asyncProperty(content, otherHeaders, async ({ body, status }, others) => {
        const response = new Response(body, {
          headers: [...RSC_PAYLOAD, ...others, ["cache-control", PAGE_CACHE_CONTROL]],
          status,
        });
        const originalHeaders = headersExceptCacheControl(response);

        const result = withRscCacheControl(pageRequest(RSC_REQUEST), response);

        expect(result.status).toBe(status);
        expect(headersExceptCacheControl(result)).toEqual(originalHeaders);
        expect(result.body === null).toBe(body === null);
        expect(new Uint8Array(await result.arrayBuffer())).toEqual(body ?? new Uint8Array());
      }),
    );
  });

  it("returns every other response itself, with its own Cache-Control", () => {
    fc.assert(
      fc.property(
        content,
        otherHeaders,
        fc.constantFrom<HeaderEntry[]>([], [["rsc", "0"]]),
        fc.constantFrom<HeaderEntry[]>([], HTML),
        ({ body, status }, others, requestHeaders, contentType) => {
          const response = new Response(body, {
            headers: [...contentType, ...others, ["cache-control", PAGE_CACHE_CONTROL]],
            status,
          });

          const result = withRscCacheControl(pageRequest(requestHeaders), response);

          expect(result).toBe(response);
          expect(result.headers.get("cache-control")).toBe(PAGE_CACHE_CONTROL);
        },
      ),
    );
  });
});
