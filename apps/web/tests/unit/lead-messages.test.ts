// @vitest-environment happy-dom
import type { LeadDetailsDto, LeadMessageDto } from "@huglead/shared/dtos";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LeadMessages } from "../../src/components/leads/LeadMessages";
import type { ChangeLead } from "../../src/hooks/useChangeLead";
import { buttonNamed, click, mount, unmountAll } from "../support/dom";
import { previewLeadFixture } from "../support/lead-preview-fixture";

const change = vi.fn<ChangeLead["change"]>();
const changeLead: ChangeLead = { change, pendingReason: undefined, statusOf: () => "idle" };

const DIRECT: LeadMessageDto = {
  channel: "direct",
  sendTo: "https://linkedin.com/in/robin",
  sent: false,
  subject: null,
  text: "Hi Robin",
};
const REPLY: LeadMessageDto = { ...DIRECT, channel: "reply" };

function open(status: LeadDetailsDto["status"], messages: LeadMessageDto[]): void {
  const lead: LeadDetailsDto = {
    ...previewLeadFixture(),
    companyIndustry: null,
    companyLocation: null,
    companySize: null,
    companyWebsite: null,
    messages,
    profileUrl: null,
    signals: [],
    status,
    templateIssue: null,
  };

  mount(createElement(LeadMessages, { changeLead, lead }));
}

function undoButtons(): number {
  return [...document.querySelectorAll("button")].filter(
    ({ textContent }) => textContent === "Undo",
  ).length;
}

afterEach(() => {
  unmountAll();
  change.mockReset();
});

describe("taking back that a lead was contacted", () => {
  it("is possible when none of the messages is known to be the one that was sent", () => {
    open("contacted", [DIRECT, REPLY]);

    click(buttonNamed("Undo"));

    expect(change).toHaveBeenCalledExactlyOnceWith({ type: "undo_sent" });
  });

  it("is offered once, at the message that was sent", () => {
    open("contacted", [{ ...DIRECT, sent: true }, REPLY]);

    expect(undoButtons()).toBe(1);
  });

  it("is not offered before the lead was contacted, or after it replied", () => {
    open("ready", [DIRECT]);
    open("replied", [DIRECT]);

    expect(undoButtons()).toBe(0);
  });
});
