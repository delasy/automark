import { LeadStatusSchema, type LeadListDto } from "@huglead/shared/dtos";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  countFoundLeads,
  isFindingLeads,
  leadsHref,
  leadStatusFilters,
  readLeadsView,
} from "../../src/lib/leads-view";

const NO_LEADS = {
  new: 0,
  ready: 0,
  contacted: 0,
  replied: 0,
  meeting: 0,
  won: 0,
  rejected: 0,
  hidden: 0,
};

describe("the address of the leads page", () => {
  it("reads back every view it writes, and leaves out what is the default", () => {
    const view = fc.record({
      leadId: fc.option(fc.uuid()),
      page: fc.integer({ min: 1, max: 10_000 }),
      status: fc.option(fc.constantFrom(...LeadStatusSchema.options)),
    });

    fc.assert(
      fc.property(view, (shown) => {
        const { pathname, searchParams } = new URL(leadsHref("acme", shown), "https://app.test");

        expect(pathname).toBe("/acme");
        expect(readLeadsView(searchParams)).toEqual(shown);
      }),
    );
    expect(leadsHref("acme", {})).toBe("/acme");
  });

  it.each(["page=0", "page=two", "page=1.5", "status=gone", "status=", "lead="])(
    "opens the first page of all leads for %s",
    (search) => {
      expect(readLeadsView(new URLSearchParams(search))).toEqual({
        leadId: null,
        page: 1,
        status: null,
      });
    },
  );
});

describe("isFindingLeads", () => {
  it.each<{ activity: LeadListDto["activity"]; preparing: number; expected: boolean }>([
    { activity: "reading_website", preparing: 0, expected: true },
    { activity: "searching", preparing: 0, expected: true },
    { activity: "watching", preparing: 1, expected: true },
    { activity: "watching", preparing: 0, expected: false },
    { activity: "paused", preparing: 0, expected: false },
  ])("is $expected while $activity with $preparing being prepared", (state) => {
    const list = {
      activity: state.activity,
      setupIssue: null,
      counts: { ...NO_LEADS, new: state.preparing },
      leads: [],
      page: 1,
      pageSize: 25,
      total: 0,
    };

    expect(isFindingLeads(list)).toBe(state.expected);
  });
});

describe("countFoundLeads", () => {
  it("counts every lead but the rejected and the hidden ones", () => {
    const counts = {
      new: 1,
      ready: 2,
      contacted: 4,
      replied: 8,
      meeting: 16,
      won: 32,
      rejected: 64,
      hidden: 128,
    };

    expect(countFoundLeads({ counts })).toBe(63);
  });
});

describe("leadStatusFilters", () => {
  it.each<{
    counts: Partial<LeadListDto["counts"]>;
    expected: string[];
    shown: LeadListDto["leads"][number]["status"] | null;
    when: string;
  }>([
    { when: "there are no leads", counts: {}, shown: null, expected: [] },
    { when: "all leads have one status", counts: { ready: 3 }, shown: null, expected: ["ready"] },
    {
      when: "leads have two statuses",
      counts: { contacted: 1, ready: 3 },
      shown: null,
      expected: ["ready", "contacted"],
    },
    {
      when: "the only leads are rejected, which All leaves out",
      counts: { rejected: 2 },
      shown: null,
      expected: ["rejected"],
    },
    {
      when: "some leads don't match the targeting",
      counts: { hidden: 2, ready: 1, rejected: 1 },
      shown: null,
      expected: ["ready", "rejected", "hidden"],
    },
    {
      when: "the open status has just lost its last lead",
      counts: { contacted: 1 },
      shown: "ready",
      expected: ["ready", "contacted"],
    },
  ])("offers $expected when $when", ({ counts, expected, shown }) => {
    expect(leadStatusFilters({ counts: { ...NO_LEADS, ...counts } }, shown)).toEqual(expected);
  });
});
