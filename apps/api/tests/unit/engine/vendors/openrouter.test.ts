import { httpStatus } from "@huglead/shared/constants";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import type { ProviderUsageInput } from "../../../../src/engine/usage.js";
import {
  completeStructured,
  type StructuredCompletionRequest,
} from "../../../../src/engine/vendors/openrouter.js";
import { answerFetch, installFetchRoutes } from "../../../helpers/fetch-routes.js";

interface MockEnv {
  OPENROUTER_API_KEY: string | undefined;
}

const { mockEnv } = vi.hoisted(() => {
  const env: MockEnv = { OPENROUTER_API_KEY: undefined };
  return { mockEnv: env };
});

vi.mock("../../../../src/env.js", () => ({ env: mockEnv }));

const COMPLETIONS_URL = "https://openrouter.ai/api/v1/chat/completions";

const GradeSchema = z.object({ intent: z.int().min(0).max(100), reason: z.string() });

const grade: StructuredCompletionRequest<z.infer<typeof GradeSchema>> = {
  operation: "grade",
  model: "example/small-model",
  name: "grade",
  schema: GradeSchema,
  messages: [
    { role: "system", content: "Grade the post." },
    { role: "user", content: "Which CRM fits a two-person team?" },
  ],
  maxTokens: 300,
};

const graded = { intent: 80, reason: "Asks for a tool" };
const billed = { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120, cost: 0.0001234 };

const usage: ProviderUsageInput[] = [];
const recordUsage = async (row: ProviderUsageInput): Promise<void> => {
  usage.push(row);
};

function choice(content: string | null, finishReason = "stop") {
  return { finish_reason: finishReason, message: { role: "assistant", content } };
}

beforeEach(() => {
  usage.length = 0;
  mockEnv.OPENROUTER_API_KEY = "openrouter-test-key";
  installFetchRoutes();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("completeStructured", () => {
  it("asks for strict JSON, returns the validated value and records tokens and cost", async () => {
    const requests = answerFetch(COMPLETIONS_URL, () =>
      Response.json({ choices: [choice(JSON.stringify(graded))], usage: billed }),
    );

    await expect(completeStructured({ ...grade, temperature: 0 }, recordUsage)).resolves.toEqual(
      graded,
    );

    expect(requests).toHaveLength(1);
    expect(requests[0]?.method).toBe("POST");
    expect(requests[0]?.headers.get("authorization")).toBe("Bearer openrouter-test-key");
    await expect(requests[0]?.json()).resolves.toEqual({
      model: "example/small-model",
      messages: grade.messages,
      max_tokens: 300,
      temperature: 0,
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "grade",
          strict: true,
          schema: {
            $schema: "https://json-schema.org/draft/2020-12/schema",
            type: "object",
            properties: {
              intent: { type: "integer", minimum: 0, maximum: 100 },
              reason: { type: "string" },
            },
            required: ["intent", "reason"],
            additionalProperties: false,
          },
        },
      },
      provider: { require_parameters: true },
    });
    expect(usage).toEqual([
      { provider: "openrouter", operation: "grade", units: 120, costMicros: 123 },
    ]);
  });

  it("sends the reasoning effort it is given", async () => {
    const requests = answerFetch(COMPLETIONS_URL, () =>
      Response.json({ choices: [choice(JSON.stringify(graded))], usage: billed }),
    );

    await completeStructured({ ...grade, reasoningEffort: "low" }, recordUsage);

    await expect(requests[0]?.json()).resolves.toMatchObject({ reasoning: { effort: "low" } });
  });

  it.each([
    {
      answer: "a top-level error",
      body: { error: { code: 502, message: "Provider returned error" } },
      place: "answer.error",
    },
    {
      answer: "an error on the choice",
      body: { choices: [{ ...choice(JSON.stringify(graded)), error: { code: 502 } }] },
      place: "answer.choices.0.error",
    },
    {
      answer: "a choice that finished with an error",
      body: { choices: [choice(JSON.stringify(graded), "error")] },
      place: "answer.choices.0.finish_reason",
    },
    {
      answer: "a cut off text",
      body: { choices: [choice(JSON.stringify(graded), "length")] },
      place: "answer.choices.0.finish_reason",
    },
    {
      answer: "no text",
      body: { choices: [choice(null)] },
      place: "answer.choices.0.message.content",
    },
    {
      answer: "text that is not JSON",
      body: { choices: [choice("Jane Example wants a CRM")] },
      place: "answer.choices.0.message.content",
    },
    {
      answer: "JSON that does not fit the schema",
      body: { choices: [choice(JSON.stringify({ ...graded, intent: 101 }))] },
      place: "answer.choices.0.message.content.intent",
    },
  ])("can be retried after $answer, whose cost is recorded", async ({ body, place }) => {
    answerFetch(COMPLETIONS_URL, () => Response.json({ ...body, usage: billed }));

    const failure = completeStructured(grade, recordUsage);

    await expect(failure).rejects.toMatchObject({
      name: "VendorError",
      provider: "openrouter",
      retryable: true,
      code: "invalid_response",
    });
    await expect(failure).rejects.toThrow(place);
    await expect(failure).rejects.not.toThrow("Jane Example");
    expect(usage).toMatchObject([{ units: 120, costMicros: 123 }]);
  });

  it("asks once more with more room when the answer was cut off, and never uses half of one", async () => {
    const answers = [choice(JSON.stringify(graded), "length"), choice(JSON.stringify(graded))];
    const requests = answerFetch(COMPLETIONS_URL, () =>
      Response.json({ choices: [answers.shift()], usage: billed }),
    );

    await expect(
      completeStructured({ ...grade, maxTokensWhenCutOff: 1200 }, recordUsage),
    ).resolves.toEqual(graded);

    const sent = await Promise.all(requests.map(async (request) => request.json()));
    expect(sent).toMatchObject([{ max_tokens: 300 }, { max_tokens: 1200 }]);
    expect(usage).toHaveLength(2);
  });

  it.each([
    { finishReason: "length", room: 1200, tries: 2 },
    { finishReason: "length", room: grade.maxTokens, tries: 1 },
    { finishReason: "error", room: 1200, tries: 1 },
  ])(
    "gives up after $tries tries that end with $finishReason and room for $room",
    async ({ finishReason, room, tries }) => {
      const requests = answerFetch(COMPLETIONS_URL, () =>
        Response.json({ choices: [choice(JSON.stringify(graded), finishReason)], usage: billed }),
      );

      await expect(
        completeStructured({ ...grade, maxTokensWhenCutOff: room }, recordUsage),
      ).rejects.toMatchObject({ code: "invalid_response" });

      expect(requests).toHaveLength(tries);
    },
  );

  it.each([
    { code: "cut_off", retryable: false, status: httpStatus.PAYMENT_REQUIRED },
    { code: "500", retryable: true, status: httpStatus.INTERNAL_SERVER_ERROR },
  ])(
    "answers $code when the longer ask after a cut-off answer is refused with $status",
    async ({ code, retryable, status }) => {
      const answers = [
        Response.json({ choices: [choice("{", "length")], usage: billed }),
        Response.json({ error: { code: status, message: "Refused" } }, { status }),
      ];
      answerFetch(COMPLETIONS_URL, () => answers.shift() ?? Response.error());

      await expect(
        completeStructured({ ...grade, maxTokensWhenCutOff: 1200 }, recordUsage),
      ).rejects.toMatchObject({ code, retryable });
    },
  );

  it.each([
    { code: "402", metadata: null, retryAfter: null, retryable: false, waits: null },
    {
      code: "402",
      metadata: { reason: "Not a code!" },
      retryAfter: "30",
      retryable: true,
      waits: 30,
    },
    {
      code: "402 in_flight_budget_exhausted",
      metadata: { reason: "in_flight_budget_exhausted" },
      retryAfter: "120",
      retryable: true,
      waits: 120,
    },
  ])(
    "reads status 402 with Retry-After $retryAfter as $code, retryable: $retryable",
    async ({ code, metadata, retryAfter, retryable, waits }) => {
      answerFetch(COMPLETIONS_URL, () =>
        Response.json(
          { error: { code: 402, message: "Insufficient credits", metadata } },
          {
            status: httpStatus.PAYMENT_REQUIRED,
            headers: retryAfter === null ? {} : { "Retry-After": retryAfter },
          },
        ),
      );

      await expect(completeStructured(grade, recordUsage)).rejects.toMatchObject({
        retryable,
        code,
        status: httpStatus.PAYMENT_REQUIRED,
        retryAfterSeconds: waits,
      });
      expect(usage).toEqual([]);
    },
  );

  it("fails for good without a key, before any request", async () => {
    mockEnv.OPENROUTER_API_KEY = undefined;
    const requests = answerFetch(COMPLETIONS_URL, () => Response.json({}));

    await expect(completeStructured(grade, recordUsage)).rejects.toMatchObject({
      provider: "openrouter",
      retryable: false,
      code: "missing_key",
    });
    expect(requests).toEqual([]);
  });
});
