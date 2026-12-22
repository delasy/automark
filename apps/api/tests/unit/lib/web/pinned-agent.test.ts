import { httpStatus } from "@automark/shared/constants";
import fc from "fast-check";
import type { LookupAddress, LookupOptions } from "node:dns";
import { EventEmitter } from "node:events";
import type { IncomingHttpHeaders } from "node:http";
import type { LookupFunction } from "node:net";
import { Readable } from "node:stream";
import { beforeEach, describe, expect, it, vi } from "vitest";

interface AgentOptions {
  keepAlive: boolean;
  lookup: LookupFunction;
}

interface RequestOptions {
  agent: unknown;
  auth?: string | null;
  headers?: Record<string, string>;
  method?: string;
  rejectUnauthorized?: boolean;
  servername?: string;
  signal?: AbortSignal;
}

interface FakeMessageInit {
  chunks?: readonly Uint8Array[];
  headers?: IncomingHttpHeaders;
  statusCode?: number;
}

class FakeMessage extends Readable {
  public readonly headers: IncomingHttpHeaders;
  public readonly statusCode: number | undefined;
  private readonly pending: Uint8Array[];

  public constructor(init: FakeMessageInit) {
    super();
    this.headers = init.headers ?? {};
    this.statusCode = init.statusCode;
    this.pending = [...(init.chunks ?? [])];
  }

  public override _read(): void {
    const next = this.pending.shift();
    this.push(next === undefined ? null : Buffer.from(next));
  }
}

class FakeRequest extends EventEmitter {
  public ended = false;
  public body: string | undefined;

  public end(body?: string): void {
    this.ended = true;
    this.body = body;
  }
}

interface SentRequest {
  url: URL;
  options: RequestOptions;
  respond: (message: FakeMessage) => void;
  request: FakeRequest;
}

const { captured, mockAgentDestroy, mockRequest } = vi.hoisted(() => ({
  captured: {
    keepAlive: null as boolean | null,
    lookup: null as LookupFunction | null,
    agent: null as unknown,
    sent: [] as SentRequest[],
  },
  mockAgentDestroy: vi.fn(),
  mockRequest: vi.fn(),
}));

vi.mock("node:https", () => ({
  Agent: class {
    public constructor(options: AgentOptions) {
      captured.keepAlive = options.keepAlive;
      captured.lookup = options.lookup;
      captured.agent = this;
    }

    public destroy(): void {
      mockAgentDestroy();
    }
  },
  request: mockRequest,
}));

const { createPinnedAgent } = await import("../../../../src/lib/web/pinned-agent.js");

const IPV4: LookupAddress = { address: "93.184.216.34", family: 4 };
const IPV6: LookupAddress = { address: "2606:2800:220:1::1946", family: 6 };
const AUDIO_URL = "https://cdn.example.com/clip.mp3";

function lookupThrough(
  hostname: string,
  options: LookupOptions,
): Promise<{ address: string | LookupAddress[]; family: number | undefined }> {
  const lookup = captured.lookup;

  if (lookup === null) {
    throw new Error("the agent was built without a lookup");
  }

  return new Promise((resolve, reject) => {
    lookup(hostname, options, (err, address, family) => {
      if (err !== null) {
        reject(err);
        return;
      }

      resolve({ address, family });
    });
  });
}

function lastSent(): SentRequest {
  const sent = captured.sent.at(-1);

  if (sent === undefined) {
    throw new Error("no request was sent");
  }

  return sent;
}

function isSuccessClass(status: number): boolean {
  return Math.floor(status / 100) === 2;
}

async function drain(body: ReadableStream<Uint8Array> | null): Promise<Uint8Array> {
  if (body === null) {
    throw new Error("the response carried no body");
  }

  return new Uint8Array(await new Response(body).arrayBuffer());
}

beforeEach(() => {
  vi.clearAllMocks();
  captured.keepAlive = null;
  captured.lookup = null;
  captured.agent = null;
  captured.sent = [];

  mockRequest.mockImplementation(
    (url: URL, options: RequestOptions, respond: (message: FakeMessage) => void) => {
      const request = new FakeRequest();
      captured.sent.push({ url, options, respond, request });
      return request;
    },
  );
});

describe("createPinnedAgent lookup", () => {
  it("keeps socket pooling off so the pinned lookup gates every redirect hop", () => {
    createPinnedAgent();

    expect(captured.keepAlive).toBe(false);
  });

  it("hands every pinned address to a connection that asks for all of them", async () => {
    const agent = createPinnedAgent();
    agent.pin("CDN.example.com", [IPV4, IPV6]);

    await expect(lookupThrough("cdn.example.com", { all: true })).resolves.toEqual({
      address: [IPV4, IPV6],
      family: undefined,
    });
  });

  it("hands back the first pinned address when the connection wants only one", async () => {
    const agent = createPinnedAgent();
    agent.pin("cdn.example.com", [IPV4, IPV6]);

    await expect(lookupThrough("cdn.example.com", {})).resolves.toEqual({
      address: IPV4.address,
      family: 4,
    });
  });

  it("filters the pinned addresses down to the requested numeric family", async () => {
    const agent = createPinnedAgent();
    agent.pin("cdn.example.com", [IPV4, IPV6]);

    await expect(lookupThrough("cdn.example.com", { all: true, family: 6 })).resolves.toEqual({
      address: [IPV6],
      family: undefined,
    });
  });

  it("understands the string spellings of the address families", async () => {
    const agent = createPinnedAgent();
    agent.pin("cdn.example.com", [IPV4, IPV6]);

    await expect(lookupThrough("cdn.example.com", { all: true, family: "IPv4" })).resolves.toEqual({
      address: [IPV4],
      family: undefined,
    });

    await expect(lookupThrough("cdn.example.com", { all: true, family: "IPv6" })).resolves.toEqual({
      address: [IPV6],
      family: undefined,
    });
  });

  it("refuses a host that was never vetted", async () => {
    createPinnedAgent();

    await expect(lookupThrough("attacker.example.com", { all: true })).rejects.toThrow(
      "host attacker.example.com was not validated for this request",
    );
  });

  it("does not vet a second host just because another one was pinned", async () => {
    const agent = createPinnedAgent();
    agent.pin("cdn.example.com", [IPV4]);

    await expect(lookupThrough("cdn.example.com", { all: true })).resolves.toEqual({
      address: [IPV4],
      family: undefined,
    });
    await expect(lookupThrough("attacker.example.com", {})).rejects.toThrow(
      "host attacker.example.com was not validated for this request",
    );
  });

  it("refuses a family the vetted addresses cannot satisfy", async () => {
    const agent = createPinnedAgent();
    agent.pin("cdn.example.com", [IPV4]);

    await expect(lookupThrough("cdn.example.com", { all: true, family: 6 })).rejects.toThrow(
      "host cdn.example.com was not validated for this request",
    );
  });
});

describe("createPinnedAgent fetch", () => {
  it("sends the request through the pinned agent without loosening tls", async () => {
    const agent = createPinnedAgent();
    const signal = AbortSignal.timeout(1000);

    const pending = agent.fetch(AUDIO_URL, { signal });
    const sent = lastSent();

    expect(sent.url.toString()).toBe(AUDIO_URL);
    expect(sent.options.agent).toBe(captured.agent);
    expect(sent.options.servername).toBe("cdn.example.com");
    expect(sent.options.signal).toBe(signal);
    expect(sent.options.headers).toEqual({ "accept-encoding": "identity" });
    expect(sent.options.rejectUnauthorized).toBeUndefined();
    expect(sent.request.ended).toBe(true);

    sent.respond(new FakeMessage({ statusCode: httpStatus.OK }));
    await expect(pending).resolves.toEqual(
      expect.objectContaining({ ok: true, status: httpStatus.OK }),
    );
  });

  it("defaults to a GET with no body when the caller asks for neither", async () => {
    const agent = createPinnedAgent();

    void agent.fetch(AUDIO_URL, { signal: AbortSignal.timeout(1000) });

    expect(lastSent().options.method).toBe("GET");
    expect(lastSent().request.body).toBeUndefined();
  });

  it("sends the caller's method, headers and body with its measured content length", async () => {
    const agent = createPinnedAgent();

    void agent.fetch(AUDIO_URL, {
      signal: AbortSignal.timeout(1000),
      method: "POST",
      headers: { "content-type": "application/json" },
      body: '{"jsonrpc":"2.0"}',
    });

    const sent = lastSent();

    expect(sent.options.method).toBe("POST");
    expect(sent.options.headers).toEqual({
      "accept-encoding": "identity",
      "content-type": "application/json",
      "content-length": "17",
    });
    expect(sent.request.body).toBe('{"jsonrpc":"2.0"}');
  });

  it("strips embedded credentials so the hop cannot send an authorization header", async () => {
    const agent = createPinnedAgent();

    void agent.fetch("https://admin:hunter2@cdn.example.com/clip.mp3", {
      signal: AbortSignal.timeout(1000),
    });

    const sent = lastSent();

    expect(sent.url.username).toBe("");
    expect(sent.url.password).toBe("");
    expect(sent.url.toString()).toBe(AUDIO_URL);
    expect(sent.options.auth).toBeNull();
  });

  it("leaves the sni name off a url that already names an ip", async () => {
    const agent = createPinnedAgent();
    const signal = AbortSignal.timeout(1000);

    void agent.fetch("https://93.184.216.34/clip.mp3", { signal });
    expect(lastSent().options.servername).toBeUndefined();

    void agent.fetch("https://[2606:2800:220:1::1946]/clip.mp3", { signal });
    expect(lastSent().options.servername).toBeUndefined();
  });

  it("exposes the status, headers, and streamed body of the response", async () => {
    const agent = createPinnedAgent();
    const pending = agent.fetch(AUDIO_URL, { signal: AbortSignal.timeout(1000) });

    lastSent().respond(
      new FakeMessage({
        statusCode: httpStatus.OK,
        headers: { "content-type": "audio/mpeg", "set-cookie": ["a=1", "b=2"] },
        chunks: [new Uint8Array([1, 2]), new Uint8Array([3])],
      }),
    );

    const response = await pending;

    expect(response.ok).toBe(true);
    expect(response.status).toBe(httpStatus.OK);
    expect(response.headers.get("Content-Type")).toBe("audio/mpeg");
    expect(response.headers.get("set-cookie")).toBe("a=1, b=2");
    expect(response.headers.get("content-length")).toBeNull();
    await expect(drain(response.body)).resolves.toEqual(new Uint8Array([1, 2, 3]));
  });

  it("reports a redirect as a non-ok response instead of following it", async () => {
    const agent = createPinnedAgent();
    const pending = agent.fetch(AUDIO_URL, { signal: AbortSignal.timeout(1000) });

    lastSent().respond(
      new FakeMessage({ statusCode: httpStatus.FOUND, headers: { location: "/final/clip.mp3" } }),
    );

    const response = await pending;

    expect(response.ok).toBe(false);
    expect(response.status).toBe(httpStatus.FOUND);
    expect(response.headers.get("location")).toBe("/final/clip.mp3");
    expect(captured.sent).toHaveLength(1);
  });

  it("marks a response ok exactly when its status is 2xx, as fetch does", async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 100, max: 599 }), async (status) => {
        const agent = createPinnedAgent();
        const pending = agent.fetch(AUDIO_URL, { signal: AbortSignal.timeout(1000) });

        lastSent().respond(new FakeMessage({ statusCode: status }));

        await expect(pending).resolves.toEqual(
          expect.objectContaining({ ok: isSuccessClass(status), status }),
        );
      }),
      {
        examples: [
          [httpStatus.OK - 1],
          [httpStatus.OK],
          [httpStatus.MULTIPLE_CHOICES - 1],
          [httpStatus.MULTIPLE_CHOICES],
        ],
      },
    );
  });

  it("treats a response with no status line as a failure", async () => {
    const agent = createPinnedAgent();
    const pending = agent.fetch(AUDIO_URL, { signal: AbortSignal.timeout(1000) });

    lastSent().respond(new FakeMessage({}));

    await expect(pending).resolves.toEqual(expect.objectContaining({ ok: false, status: 0 }));
  });

  it("rejects when the connection fails", async () => {
    const agent = createPinnedAgent();
    const pending = agent.fetch(AUDIO_URL, { signal: AbortSignal.timeout(1000) });

    lastSent().request.emit("error", new Error("socket hang up"));

    await expect(pending).rejects.toThrow("socket hang up");
  });
});

describe("createPinnedAgent release", () => {
  it("destroys the agent so every socket it opened goes with it", async () => {
    const agent = createPinnedAgent();

    const pending = agent.fetch(AUDIO_URL, { signal: AbortSignal.timeout(1000) });

    await agent.release();

    expect(mockAgentDestroy).toHaveBeenCalledTimes(1);
    lastSent().request.emit("error", new Error("socket destroyed"));
    await expect(pending).rejects.toThrow("socket destroyed");
  });
});
