import type { LeadWithContext, Person, Signal } from "@huglead/db";
import { describe, expect, it } from "vitest";
import { leadChannels } from "../../../../src/engine/drafting/channels.js";
import { newSignal } from "../../../helpers/engine-source.js";

const REDDIT_PROFILE = "https://reddit.com/user/robin";
const LINKEDIN_PROFILE = "https://linkedin.com/in/robin-orbit";
const CREATED_AT = new Date("2026-12-24T00:00:00.000Z");

function signal(data: Partial<Signal> = {}): Signal {
  return {
    ...newSignal("1"),
    authorMemberUrl: null,
    id: "signal-1",
    source: "reddit",
    url: "https://post.example/1",
    createdAt: CREATED_AT,
    ...data,
  };
}

function person(data: Partial<Person> = {}): Person {
  return {
    id: "person-1",
    profileUrl: REDDIT_PROFILE,
    name: null,
    role: null,
    company: null,
    companyId: null,
    location: null,
    email: null,
    enrichedAt: null,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    ...data,
  };
}

function lead(
  data: Partial<LeadWithContext>,
): Pick<LeadWithContext, "person" | "personKey" | "topSignal"> {
  return { person: null, personKey: REDDIT_PROFILE, topSignal: signal(), ...data };
}

const reply = { channel: "reply", maxLength: 1000, sendTo: "https://post.example/1" };
const direct = { channel: "direct", maxLength: 1000, sendTo: REDDIT_PROFILE };
const email = { channel: "email", maxLength: 2000, sendTo: "robin@orbit.example" };
const nowhere = { channel: "direct", maxLength: 200, sendTo: null };

describe("leadChannels", () => {
  it.each([
    ["a Reddit author", {}, [reply, direct]],
    [
      "a person with an email",
      { person: person({ email: "robin@orbit.example" }) },
      [reply, direct, email],
    ],
    ["someone on a competitor's post", { topSignal: signal({ kind: "engaging" }) }, [direct]],
    [
      "someone who commented on the founder's post",
      { topSignal: signal({ externalId: "comment:1:own:p", kind: "engaging_own" }) },
      [reply, direct],
    ],
    [
      "someone who reacted to the founder's post",
      { topSignal: signal({ externalId: "reaction:1:2:own:p", kind: "engaging_own" }) },
      [direct],
    ],
    [
      "an X author",
      { personKey: "https://x.com/robin", topSignal: signal({ source: "x" }) },
      [
        { ...reply, maxLength: 280 },
        { ...direct, sendTo: "https://x.com/robin" },
      ],
    ],
    [
      "a LinkedIn author",
      { personKey: LINKEDIN_PROFILE, topSignal: signal({ source: "linkedin" }) },
      [reply, { ...direct, maxLength: 200, sendTo: LINKEDIN_PROFILE }],
    ],
    [
      "someone who took a new role",
      {
        personKey: LINKEDIN_PROFILE,
        topSignal: signal({ source: "linkedin", kind: "job_change" }),
      },
      [{ ...direct, maxLength: 200, sendTo: LINKEDIN_PROFILE }],
    ],
    [
      "a person at a company with an open job",
      {
        person: person({ profileUrl: LINKEDIN_PROFILE }),
        personKey: "company:orbit.example",
        topSignal: signal({ source: "linkedin", kind: "hiring" }),
      },
      [{ ...direct, maxLength: 200, sendTo: LINKEDIN_PROFILE }],
    ],
    [
      "a person looked up on another site than their post",
      { person: person({ profileUrl: LINKEDIN_PROFILE }) },
      [reply, { ...direct, maxLength: 200, sendTo: LINKEDIN_PROFILE }],
    ],
    ["an author known by handle only", { personKey: "reddit:robin" }, [reply]],
    [
      "a company in the news",
      { personKey: "company:orbit.example", topSignal: signal({ source: "web" }) },
      [nowhere],
    ],
    [
      "a profile nobody can be messaged on",
      { personKey: "https://linkedin.com/company/orbit", topSignal: null },
      [nowhere],
    ],
  ])("reaches %s", (_case, data, channels) => {
    expect(leadChannels(lead(data))).toEqual(channels);
  });
});
