import type { LeadPreviewDto } from "@huglead/shared/dtos";
import { describe, expect, it } from "vitest";
import {
  previewLeadSubtitle,
  previewLines,
  previewOutcomeOf,
  withDecision,
  type PreviewOutcome,
} from "../../src/lib/lead-preview";
import { leadPreviewFixture, previewLeadFixture } from "../support/lead-preview-fixture";

const NOT_PLANNED: LeadPreviewDto["searches"] = { done: 0, planning: true, sources: [], total: 0 };

function searches(done: number): LeadPreviewDto["searches"] {
  return { ...leadPreviewFixture().searches, done };
}

describe("previewOutcomeOf", () => {
  const leads = [previewLeadFixture()];

  it.each<[string, LeadPreviewDto | null, PreviewOutcome]>([
    ["there is no preview", null, "failed"],
    ["no search ran", leadPreviewFixture({ status: "failed" }), "failed"],
    ["it is still running", leadPreviewFixture({ leads }), "searching"],
    ["it found somebody", leadPreviewFixture({ leads, status: "done" }), "found"],
    ["it found nobody", leadPreviewFixture({ status: "done" }), "none"],
  ])("tells how the preview went when %s", (_case, preview, outcome) => {
    expect(previewOutcomeOf(preview)).toBe(outcome);
  });
});

describe("previewLines", () => {
  it.each<[string, Pick<LeadPreviewDto, "posts" | "searches">, string[]]>([
    [
      "it is planned",
      { posts: { found: 0, read: 0 }, searches: NOT_PLANNED },
      ["active", "waiting", "waiting", "waiting"],
    ],
    [
      "posts arrive while more searches are chosen",
      { posts: { found: 12, read: 8 }, searches: { ...searches(5), planning: true, total: 5 } },
      ["done", "active", "active", "waiting"],
    ],
    [
      "posts arrive before the searches are listed",
      { posts: { found: 7, read: 7 }, searches: NOT_PLANNED },
      ["done", "active", "active", "waiting"],
    ],
    [
      "the first searches run",
      { posts: { found: 0, read: 0 }, searches: searches(0) },
      ["done", "active", "waiting", "waiting"],
    ],
    [
      "posts arrive",
      { posts: { found: 12, read: 0 }, searches: searches(3) },
      ["done", "active", "active", "waiting"],
    ],
    [
      "the searches are over",
      { posts: { found: 40, read: 12 }, searches: searches(9) },
      ["done", "done", "active", "waiting"],
    ],
    [
      "every post is read",
      { posts: { found: 40, read: 40 }, searches: searches(9) },
      ["done", "done", "done", "active"],
    ],
    [
      "the searches found no post",
      { posts: { found: 0, read: 0 }, searches: searches(9) },
      ["done", "done", "done", "active"],
    ],
  ])("ticks what is over when %s", (_case, progress, states) => {
    expect(previewLines(progress).map(({ state }) => state)).toEqual(states);
  });

  it("counts only what is known, and names the places that are searched", () => {
    const planned = previewLines({ posts: { found: 0, read: 0 }, searches: NOT_PLANNED });
    const growing = previewLines({
      posts: { found: 0, read: 0 },
      searches: { ...searches(5), planning: true, total: 5 },
    });
    const running = previewLines({ posts: { found: 40, read: 12 }, searches: searches(4) });

    expect(planned.map(({ detail }) => detail)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    expect(growing[1]?.detail).toBeUndefined();
    expect(planned[1]?.label).toBe("Searching for posts");
    expect(running.map(({ detail }) => detail)).toEqual([
      undefined,
      "4 of 9",
      "12 of 40",
      undefined,
    ]);
    expect(running[1]?.label).toBe("Searching LinkedIn, Reddit and X");
  });
});

describe("previewLeadSubtitle", () => {
  it.each([
    [{}, "Studio owner\u00a0\u00b7 Orbit Studio\u00a0\u00b7 Lisbon, Portugal"],
    [{ role: null }, "Orbit Studio\u00a0\u00b7 Lisbon, Portugal"],
    [{ company: null, location: null }, "Studio owner"],
    [{ company: null, role: null }, "Lisbon, Portugal"],
    [{ company: null, location: null, role: null }, ""],
  ])("says only what is known: %o", (lead, subtitle) => {
    expect(previewLeadSubtitle(previewLeadFixture(lead))).toBe(subtitle);
  });
});

describe("withDecision", () => {
  it("shows a decision on its lead, and leaves the others and what is known of it alone", () => {
    const first = previewLeadFixture({ id: "first" });
    const second = previewLeadFixture({ id: "second" });
    const decision = { ...first, name: "Changed", rejectionCode: "wrong_role" } as const;

    const { leads } = withDecision(leadPreviewFixture({ leads: [first, second] }), {
      ...decision,
      status: "rejected",
    });

    expect(leads).toEqual([{ ...first, rejectionCode: "wrong_role", status: "rejected" }, second]);
  });
});
