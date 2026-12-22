import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { httpStatus } from "../../src/constants/http-status.constant.js";
import { forwardToPosthog } from "../../src/utils/posthog-proxy.util.js";

const ORIGIN = "https://automark.example";
const POSTHOG_KEY = "phc_key";

const OVERSIZED_BODY_BYTES = 8 * 1024 * 1024 + 1;

const fetchMock = vi.fn<typeof fetch>();

interface ForwardedCall {
  headers: Headers;
  init: RequestInit;
  url: string;
}

function assertResponse(response: Response | null): asserts response is Response {
  if (response === null) {
    throw new Error("expected forwardToPosthog to answer the request");
  }
}

function forwardedCall(): ForwardedCall {
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [input, init] = fetchMock.mock.calls[0] ?? [];

  if (input === undefined || init === undefined) {
    throw new Error("expected fetch to be called with a URL and init");
  }

  return {
    headers: new Headers(init.headers),
    init,
    url: input instanceof Request ? input.url : String(input),
  };
}

function eventRequest(init: RequestInit = {}): Request {
  return new Request(`${ORIGIN}/rx/e/?ip=0&ver=1.200.0`, {
    body: JSON.stringify({ event: "$pageview" }),
    method: "POST",
    ...init,
  });
}

function forward(request: Request): Promise<Response | null> {
  return forwardToPosthog(request, POSTHOG_KEY);
}

function streamedEventRequest(byteLength: number): Request {
  const chunk = new Uint8Array(1024 * 1024);
  let remaining = byteLength;

  return new Request(`${ORIGIN}/rx/s/`, {
    body: new ReadableStream<Uint8Array>({
      pull(controller) {
        if (remaining <= 0) {
          controller.close();
          return;
        }

        const size = Math.min(remaining, chunk.byteLength);
        remaining -= size;
        controller.enqueue(chunk.slice(0, size));
      },
    }),
    duplex: "half",
    method: "POST",
  });
}

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(new Response(null, { status: httpStatus.OK }));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("forwardToPosthog", () => {
  describe("paths outside /rx/", () => {
    it("returns null without calling PostHog for a site page", async () => {
      expect(await forward(new Request(`${ORIGIN}/pricing`))).toBeNull();

      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("returns null for the bare /rx path", async () => {
      expect(await forward(new Request(`${ORIGIN}/rx`))).toBeNull();

      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("returns null for a path that only shares the /rx prefix", async () => {
      expect(await forward(new Request(`${ORIGIN}/rxjs/e/`))).toBeNull();
      expect(await forward(new Request(`${ORIGIN}/api/rx/e/`))).toBeNull();

      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe("without a PostHog key", () => {
    it("answers 404 for every /rx/ path while the key is unset or empty", async () => {
      for (const key of [undefined, ""]) {
        for (const request of [
          new Request(`${ORIGIN}/rx/static/array.js`),
          new Request(`${ORIGIN}/rx/array/phc_key/config.js`),
          eventRequest(),
        ]) {
          const response = await forwardToPosthog(request, key);

          assertResponse(response);
          expect(response.status, `${request.method} ${request.url}`).toBe(httpStatus.NOT_FOUND);
        }
      }

      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("still returns null for a site page", async () => {
      expect(await forwardToPosthog(new Request(`${ORIGIN}/pricing`), undefined)).toBeNull();
    });
  });

  describe("method", () => {
    it("answers 405 with Allow for any method but GET and POST", async () => {
      for (const method of ["DELETE", "HEAD", "OPTIONS", "PATCH", "PUT"]) {
        const response = await forward(new Request(`${ORIGIN}/rx/e/`, { method }));

        assertResponse(response);
        expect(response.status, method).toBe(httpStatus.METHOD_NOT_ALLOWED);
        expect(response.headers.get("allow"), method).toBe("GET, POST");
      }

      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe("remote config", () => {
    it("answers 404 for another project's /rx/array/ path", async () => {
      for (const path of [
        "/rx/array/phc_other/config.js",
        "/rx/array/phc_keyx/config",
        "/rx/array/",
      ]) {
        const response = await forward(new Request(`${ORIGIN}${path}`));

        assertResponse(response);
        expect(response.status, path).toBe(httpStatus.NOT_FOUND);
      }

      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("answers 404 for another project's path spelled with an empty segment or an escape", async () => {
      for (const path of ["/rx//array/phc_other/config.js", "/rx/%61rray/phc_other/config.js"]) {
        const response = await forward(new Request(`${ORIGIN}${path}`));

        assertResponse(response);
        expect(response.status, path).toBe(httpStatus.NOT_FOUND);
      }

      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("forwards the configured project's remote config", async () => {
      await forward(new Request(`${ORIGIN}/rx/array/phc_key/config`));

      expect(forwardedCall().url).toBe("https://eu-assets.i.posthog.com/array/phc_key/config");
    });
  });

  describe("body size", () => {
    it("answers 413 without reading the body when Content-Length is over the cap", async () => {
      const request = new Request(`${ORIGIN}/rx/s/`, {
        body: "x",
        headers: { "content-length": String(OVERSIZED_BODY_BYTES) },
        method: "POST",
      });

      const response = await forward(request);

      assertResponse(response);
      expect(response.status).toBe(httpStatus.CONTENT_TOO_LARGE);
      expect(request.bodyUsed).toBe(false);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("answers 413 once a body with no Content-Length streams past the cap", async () => {
      const response = await forward(streamedEventRequest(OVERSIZED_BODY_BYTES));

      assertResponse(response);
      expect(response.status).toBe(httpStatus.CONTENT_TOO_LARGE);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("forwards a streamed body right at the cap in full", async () => {
      await forward(streamedEventRequest(OVERSIZED_BODY_BYTES - 1));

      const { body } = forwardedCall().init;
      expect(body instanceof ArrayBuffer ? body.byteLength : null).toBe(OVERSIZED_BODY_BYTES - 1);
    });
  });

  describe("upstream host", () => {
    it("sends /rx/static/* to the EU assets host", async () => {
      await forward(new Request(`${ORIGIN}/rx/static/array.js?v=1.200.0`));

      expect(forwardedCall().url).toBe("https://eu-assets.i.posthog.com/static/array.js?v=1.200.0");
    });

    it("sends /rx/array/* to the EU assets host", async () => {
      await forward(new Request(`${ORIGIN}/rx/array/phc_key/config.js`));

      expect(forwardedCall().url).toBe("https://eu-assets.i.posthog.com/array/phc_key/config.js");
    });

    it("sends event capture to the EU ingest host with the query string kept", async () => {
      await forward(eventRequest());

      expect(forwardedCall().url).toBe("https://eu.i.posthog.com/e/?ip=0&ver=1.200.0");
    });

    it("sends replay and flag calls to the EU ingest host", async () => {
      await forward(new Request(`${ORIGIN}/rx/s/`, { body: "x", method: "POST" }));
      await forward(new Request(`${ORIGIN}/rx/flags/?v=2`));

      expect(String(fetchMock.mock.calls[0]?.[0])).toBe("https://eu.i.posthog.com/s/");
      expect(String(fetchMock.mock.calls[1]?.[0])).toBe("https://eu.i.posthog.com/flags/?v=2");
    });

    it("sends a path that only starts like an asset prefix to the ingest host", async () => {
      await forward(new Request(`${ORIGIN}/rx/statics/x`));

      expect(forwardedCall().url).toBe("https://eu.i.posthog.com/statics/x");
    });
  });

  describe("request", () => {
    it("passes the method and the body bytes through", async () => {
      const body = new Uint8Array([0x1f, 0x8b, 0x08, 0x00, 0xff, 0x00]);

      await forward(eventRequest({ body }));

      const { init } = forwardedCall();
      expect(init.method).toBe("POST");
      expect(init.body).toBeInstanceOf(ArrayBuffer);
      expect(init.body instanceof ArrayBuffer ? new Uint8Array(init.body) : null).toEqual(body);
    });

    it("sends no body for a GET", async () => {
      await forward(new Request(`${ORIGIN}/rx/static/array.js`));

      const { init } = forwardedCall();
      expect(init.method).toBe("GET");
      expect(init.body).toBeNull();
    });

    it("passes Content-Type, Content-Encoding and User-Agent through", async () => {
      await forward(
        eventRequest({
          headers: {
            "content-encoding": "gzip",
            "content-type": "text/plain",
            "user-agent": "Mozilla/5.0 Test",
          },
        }),
      );

      const { headers } = forwardedCall();
      expect(headers.get("content-encoding")).toBe("gzip");
      expect(headers.get("content-type")).toBe("text/plain");
      expect(headers.get("user-agent")).toBe("Mozilla/5.0 Test");
    });

    it("never forwards the visitor's cookies", async () => {
      const request = eventRequest({
        headers: { cookie: "better-auth.session_token=secret; automark-consent=x" },
      });
      expect(request.headers.get("cookie")).not.toBeNull();

      await forward(request);

      expect(forwardedCall().headers.get("cookie")).toBeNull();
    });

    it("forwards none of the other browser headers", async () => {
      await forward(
        eventRequest({
          headers: {
            authorization: "Bearer secret",
            "content-type": "application/json",
            origin: ORIGIN,
            referer: `${ORIGIN}/signup?email=ada%40example.com`,
            "x-custom": "1",
          },
        }),
      );

      expect(Array.from(forwardedCall().headers.keys())).toEqual(["content-type"]);
    });

    it("lets the upstream URL set Host instead of the site's host", async () => {
      const request = eventRequest({ headers: { host: "automark.example" } });
      expect(request.headers.get("host")).toBe("automark.example");

      await forward(request);

      const { headers, url } = forwardedCall();
      expect(headers.get("host")).toBeNull();
      expect(new URL(url).host).toBe("eu.i.posthog.com");
    });

    it("sets X-Forwarded-For from CF-Connecting-IP", async () => {
      await forward(eventRequest({ headers: { "cf-connecting-ip": "203.0.113.7" } }));

      const { headers } = forwardedCall();
      expect(headers.get("x-forwarded-for")).toBe("203.0.113.7");
      expect(headers.get("cf-connecting-ip")).toBeNull();
    });

    it("replaces a client-sent X-Forwarded-For with CF-Connecting-IP", async () => {
      await forward(
        eventRequest({
          headers: { "cf-connecting-ip": "203.0.113.7", "x-forwarded-for": "198.51.100.1" },
        }),
      );

      expect(forwardedCall().headers.get("x-forwarded-for")).toBe("203.0.113.7");
    });

    it("sends no X-Forwarded-For without CF-Connecting-IP", async () => {
      await forward(eventRequest({ headers: { "x-forwarded-for": "198.51.100.1" } }));

      expect(forwardedCall().headers.get("x-forwarded-for")).toBeNull();
    });
  });

  describe("response", () => {
    it("returns PostHog's status, status text and body", async () => {
      fetchMock.mockResolvedValueOnce(
        new Response('{"status":1}', { status: httpStatus.OK, statusText: "OK" }),
      );

      const response = await forward(eventRequest());

      assertResponse(response);
      expect(response.status).toBe(httpStatus.OK);
      expect(response.statusText).toBe("OK");
      expect(await response.text()).toBe('{"status":1}');
    });

    it("passes an upstream error status through, such as a quota limit", async () => {
      fetchMock.mockResolvedValueOnce(
        new Response("quota", {
          status: httpStatus.TOO_MANY_REQUESTS,
          statusText: "Too Many Requests",
        }),
      );

      const response = await forward(eventRequest());

      assertResponse(response);
      expect(response.status).toBe(httpStatus.TOO_MANY_REQUESTS);
      expect(response.statusText).toBe("Too Many Requests");
    });

    it("returns the caching and content headers of an asset", async () => {
      fetchMock.mockResolvedValueOnce(
        new Response("asset", {
          headers: {
            "cache-control": "public, max-age=31536000",
            "content-type": "application/javascript",
            etag: '"abc"',
            "last-modified": "Wed, 21 Oct 2026 07:28:00 GMT",
          },
        }),
      );

      const response = await forward(new Request(`${ORIGIN}/rx/static/array.js`));

      assertResponse(response);
      expect(response.headers.get("cache-control")).toBe("public, max-age=31536000");
      expect(response.headers.get("content-type")).toBe("application/javascript");
      expect(response.headers.get("etag")).toBe('"abc"');
      expect(response.headers.get("last-modified")).toBe("Wed, 21 Oct 2026 07:28:00 GMT");
    });

    it("tells the browser not to sniff a relayed response's type", async () => {
      fetchMock.mockResolvedValueOnce(
        new Response("asset", { headers: { "content-type": "application/javascript" } }),
      );

      const response = await forward(new Request(`${ORIGIN}/rx/static/array.js`));

      assertResponse(response);
      expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    });

    it("drops PostHog's cookies, encoding, length and CORS headers", async () => {
      fetchMock.mockResolvedValueOnce(
        new Response("ok", {
          headers: {
            "access-control-allow-origin": "*",
            "content-encoding": "gzip",
            "content-length": "2",
            "set-cookie": "ph=1; Domain=posthog.com",
            vary: "origin",
          },
        }),
      );

      const response = await forward(eventRequest());

      assertResponse(response);
      expect(response.headers.get("access-control-allow-origin")).toBeNull();
      expect(response.headers.get("content-encoding")).toBeNull();
      expect(response.headers.get("content-length")).toBeNull();
      expect(response.headers.get("set-cookie")).toBeNull();
      expect(response.headers.get("vary")).toBeNull();
    });

    it("answers 502 with no body when PostHog can't be reached", async () => {
      fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));

      const response = await forward(eventRequest());

      assertResponse(response);
      expect(response.status).toBe(httpStatus.BAD_GATEWAY);
      expect(await response.text()).toBe("");
    });

    it("answers 502 when the request body can't be read", async () => {
      const request = eventRequest();
      await request.text();

      const response = await forward(request);

      assertResponse(response);
      expect(response.status).toBe(httpStatus.BAD_GATEWAY);
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });
});
