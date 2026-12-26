import { templateVariables } from "@huglead/shared/constants";
import { templateToken } from "@huglead/shared/utils";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { OwnTemplate } from "../../../../src/engine/drafting/own-template.js";
import { templateMessagesOf } from "../../../../src/engine/drafting/template-messages.js";
import {
  type TemplateLead,
  templateValuesOf,
} from "../../../../src/engine/drafting/template-values.js";

const PROFILE = "https://linkedin.com/in/robin-vale";
const POST = "https://www.linkedin.com/posts/robin-1";

type LeadPerson = NonNullable<TemplateLead["person"]>;
type LeadSignal = NonNullable<TemplateLead["topSignal"]>;

interface LeadParts {
  person?: Partial<LeadPerson> | null;
  personKey?: string;
  signal?: Partial<LeadSignal> | null;
}

function leadWith({ person = null, personKey = PROFILE, signal = {} }: LeadParts): TemplateLead {
  return {
    person:
      person === null
        ? null
        : {
            company: null,
            companyId: null,
            email: null,
            name: null,
            profileUrl: PROFILE,
            role: null,
            ...person,
          },
    personKey,
    topSignal:
      signal === null
        ? null
        : {
            authorHandle: null,
            authorHeadline: null,
            authorName: "Robin Vale",
            companyDomain: null,
            companyName: null,
            externalId: "post:1",
            kind: "asking",
            parentUrl: null,
            source: "linkedin",
            url: POST,
            ...signal,
          },
  };
}

function ownTemplate(text: string, template: Partial<OwnTemplate> = {}): OwnTemplate {
  return {
    product: { name: "Acme", url: "https://acme.example" },
    senderName: "Sam Founder",
    subject: null,
    text,
    ...template,
  };
}

function valuesOf(parts: LeadParts, company?: string) {
  const known = company === undefined ? undefined : { name: company };
  return templateValuesOf(leadWith(parts), known, "Sam Founder");
}

function textsOf(parts: LeadParts, template: OwnTemplate) {
  return Object.fromEntries(
    templateMessagesOf(leadWith(parts), undefined, template).messages.map(({ channel, text }) => [
      channel,
      text,
    ]),
  );
}

describe("templateValuesOf", () => {
  it("takes every value from what is known about the person", () => {
    const person = { name: "Robin Vale", role: "Head of Growth", company: "Orbit" };

    expect(valuesOf({ person })).toStrictEqual({
      first_name: "Robin",
      last_name: "Vale",
      company: "Orbit",
      job_title: "Head of Growth",
      sender_name: "Sam Founder",
    });
  });

  it("reads the job title and the employer from a headline that states them", () => {
    const signal = { authorHeadline: "🚀 Senior Product Manager at Orbit Labs | Runner" };

    expect(valuesOf({ signal })).toMatchObject({
      company: "Orbit Labs",
      job_title: "Senior Product Manager",
    });
    expect(valuesOf({ signal: { authorHeadline: "Co-Founder at Orbit Labs" } })).toMatchObject({
      company: "Orbit Labs",
      job_title: "Co-Founder",
    });
  });

  it.each([
    "Growth wizard at Orbit",
    "Currently CTO at Orbit",
    "Helping founders at Orbit",
    "Founder",
    null,
  ])("finds no job title in the headline %s", (authorHeadline) => {
    expect(valuesOf({ signal: { authorHeadline } }).job_title).toBeNull();
  });

  it.each(["https://reddit.com/user/robin", "https://x.com/robin", "reddit:robin"])(
    "does not take the display name of %s for a real name",
    (personKey) => {
      expect(valuesOf({ personKey })).toMatchObject({ first_name: null, last_name: null });
    },
  );

  it("uses the name of the matched company, never its domain", () => {
    const signal = { companyDomain: "orbit.example", kind: "job_change" } as const;

    expect(valuesOf({ signal }, "Orbit").company).toBe("Orbit");
    expect(valuesOf({ signal }).company).toBeNull();
  });

  it.each([
    "Self-Employed",
    "Stealth Startup",
    "N/A",
    "-",
    "orbit.com",
    "Orbit [beta]",
    "{first_name}",
    "@orbit",
    "O".repeat(61),
  ])("does not write %s as a company", (company) => {
    expect(valuesOf({ person: { company } }).company).toBeNull();
  });
});

describe("templateMessagesOf", () => {
  it("writes nothing to a lead that lacks a variable, and names each one that is missing", () => {
    const template = ownTemplate("Hi {first_name}, how is {company} doing? {last_name} {company}");

    expect(templateMessagesOf(leadWith({ signal: {} }), undefined, template)).toStrictEqual({
      isDisclosureAdded: false,
      issue: { missing: ["company"], tooLong: [] },
      messages: [],
    });
  });

  it("uses the words after | only for a value that is unknown", () => {
    const template = ownTemplate("Hi {first_name|there}, how is {company|your team} doing?");
    const text = "Hi Robin, how is your team doing?";

    expect(textsOf({}, template)).toStrictEqual({ direct: text, reply: text });
    expect(
      templateMessagesOf(leadWith({}), undefined, ownTemplate("{company|You}, {company}")),
    ).toMatchObject({ issue: { missing: ["company"] }, messages: [] });
  });

  it("gives the subject to the email only, and none when a value in it is unknown", () => {
    const person = { email: "robin@orbit.example", name: "Robin Vale" };
    const subjectsFor = (subject: string) => {
      const template = ownTemplate("How do you handle this?", { subject });
      const { issue, messages } = templateMessagesOf(leadWith({ person }), undefined, template);

      return { issue, subjects: messages.map(({ channel, subject: shown }) => [channel, shown]) };
    };
    const withEmail = (subject: string | null) => ({
      issue: null,
      subjects: [
        ["direct", null],
        ["reply", null],
        ["email", subject],
      ],
    });

    expect(subjectsFor("A question, {first_name}")).toStrictEqual(withEmail("A question, Robin"));
    expect(subjectsFor("Invoices at {company}")).toStrictEqual(withEmail(null));
    expect(subjectsFor("Invoices at {company|your team}")).toStrictEqual(
      withEmail("Invoices at your team"),
    );
  });

  it.each(["Acme", "https://tools.example.com/x"])(
    "says whose product it is when the words after | are %s, and only where they are used",
    (words) => {
      const template = ownTemplate(`How does {company|${words}} handle this?`);

      expect(textsOf({}, template)).toStrictEqual({
        direct: `How does ${words} handle this?`,
        reply: `How does ${words} handle this?\n\nDisclosure: Acme is my product.`,
      });
      expect(textsOf({ person: { company: "Orbit" } }, template).reply).toBe(
        "How does Orbit handle this?",
      );
    },
  );

  it("writes to each channel that is long enough, private message first", () => {
    const text = `Hi {first_name}! ${"a".repeat(191)}`;

    expect(
      templateMessagesOf(
        leadWith({ person: { email: "robin@orbit.example", name: "Robin Vale" } }),
        undefined,
        ownTemplate(text),
      ),
    ).toStrictEqual({
      isDisclosureAdded: false,
      issue: { missing: [], tooLong: [{ channel: "direct", length: 201, maxLength: 200 }] },
      messages: [
        {
          channel: "reply",
          sendTo: POST,
          subject: null,
          text: text.replace("{first_name}", "Robin"),
        },
        {
          channel: "email",
          sendTo: "robin@orbit.example",
          subject: null,
          text: text.replace("{first_name}", "Robin"),
        },
      ],
    });
  });

  it.each([
    "Try Acme for this.",
    "hey, acme does this",
    "Have a look at acme.example",
    "Have a look at https://tools.example.com/x",
    "My favorite tool Acme does this",
    "My team uses Acme for this",
    "Ask the founder of Acme",
    "Try Acme's free plan.",
    "At my company, Acme cut late payments in half.",
    "In my startup Acme does this.",
    "Acme is my tool of choice for this.",
    "I created an Acme account last month and it fixed this.",
    "I made Acme reports for my boss.",
    "We are making Acme our default.",
    "We made Acme our default.",
    "While building my app Acme helped me ship faster.",
    "My team loves our platform Acme, best purchase this year.",
    "We work on Acme and it keeps the whole team organized.",
    "Acme is our tool, hands down.",
    "I work for booking.com, and https://tools.example.com/x fixed this.",
    "I am developing v2.0 and https://tools.example.com/x helped.",
  ])("says whose product it is under a public reply that says only: %s", (text) => {
    const texts = textsOf({}, ownTemplate(text));

    expect(texts).toStrictEqual({
      direct: text,
      reply: `${text}\n\nDisclosure: Acme is my product.`,
    });
  });

  it.each([
    "I had the same problem. How do you handle it today?",
    "I built Acme for this.",
    "I'm building a tool called Acme for this.",
    "I'm the founder of Acme, so I'm biased.",
    "We made a tool for this, Acme is our product.",
    "My startup Acme does this.",
    "I've built Acme for this.",
    "I built https://acme.example for this.",
    "I made www.acme.example/tour, have a look.",
    "I built https://tools.example.com for this.",
  ])("leaves a public reply as it is when it says: %s", (text) => {
    expect(textsOf({}, ownTemplate(text)).reply).toBe(text);
  });

  it("tells the product from an ordinary word and from a lead with the same name", () => {
    const product = { name: "Close", url: "https://close.example" };
    const lead = { person: { name: "Close Vale" } };
    const replyOf = (text: string) => textsOf(lead, ownTemplate(text, { product })).reply;

    expect(replyOf("Hi {first_name}, how do you close deals today?")).toBe(
      "Hi Close, how do you close deals today?",
    );
    expect(replyOf("How do you handle this? Close does it.")).toContain("Disclosure: Close");
    expect(replyOf("How do you handle this? You can use close for it.")).toContain(
      "Disclosure: Close",
    );
  });

  it.each([
    [{ name: "Acme", url: null }, "Disclosure: Acme is my product."],
    [{ name: "{}", url: null }, "Disclosure: this is my product."],
  ])("discloses a link for %o too", (product, disclosure) => {
    const text = "See https://tools.example.com/x";

    expect(textsOf({}, ownTemplate(text, { product })).reply).toBe(`${text}\n\n${disclosure}`);
  });

  it("counts the disclosure in the length of a reply", () => {
    const text = `Acme ${"a".repeat(255)}`;
    const lead = leadWith({ personKey: "https://x.com/robin", signal: { source: "x" } });

    expect(templateMessagesOf(lead, undefined, ownTemplate(text))).toMatchObject({
      isDisclosureAdded: false,
      issue: { tooLong: [{ channel: "reply", length: 293, maxLength: 280 }] },
      messages: [{ channel: "direct" }],
    });
  });

  it("never writes a brace, a bracket or a value that is read as a variable", () => {
    const value = fc.oneof(
      fc.string(),
      fc.constantFrom(...templateVariables.map(templateToken), "[name]", "Orbit {company}"),
    );
    const parts = fc.array(
      fc.oneof(
        fc.constantFrom(...templateVariables.map(templateToken)),
        fc.constantFrom("Hi ", ", ", "Acme "),
      ),
      { minLength: 1 },
    );

    fc.assert(
      fc.property(parts, value, value, value, value, (text, name, role, company, product) => {
        const { messages } = templateMessagesOf(
          leadWith({ person: { company, name, role } }),
          { name: company },
          ownTemplate(text.join(""), { product: { name: product, url: null }, senderName: name }),
        );

        expect(messages.map((message) => message.text).join("")).not.toMatch(/[{}[\]]/);
      }),
    );
  });
});
