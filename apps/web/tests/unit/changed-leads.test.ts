import { LeadStatusSchema, type LeadStatus, type LeadSummaryDto } from "@huglead/shared/dtos";
import { describe, expect, it } from "vitest";
import {
  addChangedLead,
  canReject,
  withChangedLeads,
  type ChangedLead,
} from "../../src/lib/changed-leads";

const BEFORE = 1;
const CHANGE = 2;
const AFTER = 3;

function lead(id: string, status: LeadStatus = "ready"): LeadSummaryDto {
  return {
    company: null,
    foundAt: "2026-12-25T08:00:00.000Z",
    id,
    lacksContact: false,
    lacksMessage: false,
    name: id,
    rejectionCode: null,
    role: null,
    score: 80,
    signal: null,
    signalCount: 1,
    status,
    whyNow: null,
  };
}

function rejected(id: string): LeadSummaryDto {
  return { ...lead(id, "rejected"), rejectionCode: "wrong_role" };
}

const first = lead("first");
const second = lead("second");
const third = lead("third");
const list = [first, second, third];

function change(...leads: LeadSummaryDto[]): ChangedLead[] {
  return leads.reduce<ChangedLead[]>(
    (changed, next) => addChangedLead(changed, list, next, CHANGE),
    [],
  );
}

describe("leads the founder just decided on", () => {
  it("shows a rejection at once, and keeps the row in its place when the list drops it", () => {
    const changed = change(rejected("second"));

    expect(withChangedLeads(list, changed, BEFORE)).toEqual([first, rejected("second"), third]);
    expect(withChangedLeads([first, third], changed, AFTER)).toEqual([
      first,
      rejected("second"),
      third,
    ]);
  });

  it("keeps several rows in their order, also when nothing else is left", () => {
    const changed = change(rejected("third"), rejected("first"));

    expect(withChangedLeads([second], changed, AFTER)).toEqual([
      rejected("first"),
      second,
      rejected("third"),
    ]);
    expect(withChangedLeads([], changed, AFTER)).toEqual([rejected("first"), rejected("third")]);
  });

  it("shows an undone rejection until the list has the lead again, then what the list says", () => {
    const changed = addChangedLead(change(rejected("second")), list, second, CHANGE);
    const contacted = lead("second", "contacted");

    expect(withChangedLeads([first, third], changed, BEFORE)).toEqual(list);
    expect(withChangedLeads([first, contacted, third], changed, AFTER)).toEqual([
      first,
      contacted,
      third,
    ]);
    expect(withChangedLeads([first, third], changed, AFTER)).toEqual([first, third]);
  });

  it("ignores a lead that is not in the list", () => {
    expect(addChangedLead([], list, rejected("unknown"), CHANGE)).toEqual([]);
  });
});

describe("canReject", () => {
  it("offers it until the lead is rejected, hidden or a customer", () => {
    expect(LeadStatusSchema.options.filter(canReject)).toEqual([
      "new",
      "ready",
      "contacted",
      "replied",
      "meeting",
    ]);
  });
});
