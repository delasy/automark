import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type {
  NewLead,
  RenderedEmail,
  RenderNewLeadsParams,
  RenderPlanDowngradeDroppedParams,
} from "../src/index.js";
import {
  renderChangeEmailConfirmationEmail,
  renderChangeEmailVerificationEmail,
  renderEmailChangedEmail,
  renderEmailVerificationEmail,
  renderMagicLinkEmail,
  renderNewLeadsEmail,
  renderPasswordChangedEmail,
  renderPasswordResetEmail,
  renderPlanDowngradeDroppedEmail,
  renderTeamInviteEmail,
} from "../src/index.js";

const appUrl = "https://app.example";
const cdnUrl = "https://cdn.example";

const downgradeDropped: RenderPlanDowngradeDroppedParams = {
  appUrl,
  cdnUrl,
  billingUrl: "https://app.example/teams/huglead/billing",
  teamName: "Huglead Rocketry",
  plan: "Solo",
  currentPlan: "Team",
  date: "August 1, 2026",
};

interface TemplateCase {
  name: string;
  email: RenderedEmail;
  benign: RenderedEmail;
  cdnUrl: string;
  given: readonly string[];
  typed: readonly string[];
  subject: readonly string[];
}

const BENIGN = "x";
const STRUCTURAL = ["<", ">", '"', "'"] as const;
const FOOTER_LINE = "Sign up, start a team and pick a plan. Then build the product only you can.";
const LinkArb = fc.webUrl({ withQueryParameters: true, withFragments: true });

const TypedArb = fc.oneof(
  fc.string({ unit: "grapheme" }),
  fc.string({
    unit: fc.constantFrom(
      "<",
      ">",
      "&",
      '"',
      "'",
      "{{",
      "}}",
      "appUrl",
      "email",
      "teamName",
      " ",
      "\n",
      "a",
    ),
  }),
);

const StrangersTextArb = fc.oneof(
  TypedArb,
  fc.string({
    unit: fc.constantFrom(
      ...["\r", "\n", "\t", "\u0000", "\u001b", "\u0085", "\u2028", "\u2029"],
      ...[
        "{{unsubscribeUrl}}",
        "{{name2}}",
        "{{/lead1}}",
        "{{#more}}",
        "https://spam.example",
        "a",
      ],
    ),
  }),
);

function onOneLine(value: string): string {
  return value.replaceAll(/[\p{Cc}\u2028\u2029]/gu, " ");
}

const PlanArb = fc.constantFrom("Free", "Solo", "Team", "Business");

const SupportEmailArb = fc.emailAddress().filter((address) => !address.includes("{{"));

const LinkOnlyArb = (
  name: string,
  render: (params: { appUrl: string; cdnUrl: string; link: string }) => RenderedEmail,
): fc.Arbitrary<TemplateCase> =>
  fc.record({ appUrl: LinkArb, cdnUrl: LinkArb, link: LinkArb }).map((params) => {
    const email = render(params);
    return {
      name,
      email,
      benign: email,
      cdnUrl: params.cdnUrl,
      given: [params.appUrl, params.link],
      typed: [],
      subject: [],
    };
  });

const TemplateCaseArb: fc.Arbitrary<TemplateCase> = fc.oneof(
  LinkOnlyArb("change email verification", ({ link, ...urls }) =>
    renderChangeEmailVerificationEmail({ ...urls, verifyUrl: link }),
  ),
  LinkOnlyArb("magic link", ({ link, ...urls }) =>
    renderMagicLinkEmail({ ...urls, loginUrl: link }),
  ),
  LinkOnlyArb("email verification", ({ link, ...urls }) =>
    renderEmailVerificationEmail({ ...urls, verifyUrl: link }),
  ),
  LinkOnlyArb("password reset", ({ link, ...urls }) =>
    renderPasswordResetEmail({ ...urls, resetUrl: link }),
  ),
  fc
    .record({ appUrl: LinkArb, approveUrl: LinkArb, cdnUrl: LinkArb, newEmail: TypedArb })
    .map((params) => ({
      name: "change email confirmation",
      email: renderChangeEmailConfirmationEmail(params),
      benign: renderChangeEmailConfirmationEmail({ ...params, newEmail: BENIGN }),
      cdnUrl: params.cdnUrl,
      given: [params.appUrl, params.approveUrl],
      typed: [params.newEmail],
      subject: [],
    })),
  fc
    .record({ appUrl: LinkArb, cdnUrl: LinkArb, supportEmail: SupportEmailArb, newEmail: TypedArb })
    .map((params) => ({
      name: "email changed",
      email: renderEmailChangedEmail(params),
      benign: renderEmailChangedEmail({ ...params, newEmail: BENIGN }),
      cdnUrl: params.cdnUrl,
      given: [params.appUrl, params.supportEmail],
      typed: [params.newEmail],
      subject: [],
    })),
  fc.record({ appUrl: LinkArb, cdnUrl: LinkArb, supportEmail: SupportEmailArb }).map((params) => {
    const email = renderPasswordChangedEmail(params);
    return {
      name: "password changed",
      email,
      benign: email,
      cdnUrl: params.cdnUrl,
      given: [params.appUrl, params.supportEmail],
      typed: [],
      subject: [],
    };
  }),
  fc
    .record({
      appUrl: LinkArb,
      cdnUrl: LinkArb,
      acceptUrl: LinkArb,
      teamName: TypedArb,
      inviterName: TypedArb,
      role: fc.constantFrom("an Admin", "a Member"),
    })
    .map((params) => ({
      name: "team invite",
      email: renderTeamInviteEmail(params),
      benign: renderTeamInviteEmail({ ...params, teamName: BENIGN, inviterName: BENIGN }),
      cdnUrl: params.cdnUrl,
      given: [params.appUrl, params.acceptUrl, params.role],
      typed: [params.teamName, params.inviterName],
      subject: [params.teamName],
    })),
  fc
    .record({
      appUrl: LinkArb,
      cdnUrl: LinkArb,
      billingUrl: LinkArb,
      teamName: TypedArb,
      plan: PlanArb,
      currentPlan: PlanArb,
      date: fc.constantFrom("August 1, 2026", "December 31, 2027"),
    })
    .map((params) => ({
      name: "plan downgrade dropped",
      email: renderPlanDowngradeDroppedEmail(params),
      benign: renderPlanDowngradeDroppedEmail({ ...params, teamName: BENIGN }),
      cdnUrl: params.cdnUrl,
      given: [params.appUrl, params.billingUrl, params.plan, params.currentPlan, params.date],
      typed: [params.teamName],
      subject: [params.plan],
    })),
  fc
    .record({
      appUrl: LinkArb,
      cdnUrl: LinkArb,
      leads: fc.array(
        fc.record({
          name: StrangersTextArb,
          source: fc.constantFrom("Reddit", "X", "LinkedIn", "the web"),
          url: fc.option(LinkArb, { nil: null }),
          whyNow: fc.option(StrangersTextArb, { nil: null }),
        }),
        { minLength: 1, maxLength: 3 },
      ),
      more: fc.nat({ max: 40 }),
      unsubscribeUrl: LinkArb,
    })
    .map(({ leads, more, ...urls }) => {
      const params = { ...urls, count: leads.length + more };

      return {
        name: "new leads",
        email: renderNewLeadsEmail({ ...params, leads }),
        benign: renderNewLeadsEmail({
          ...params,
          leads: leads.map((lead) => ({
            ...lead,
            name: BENIGN,
            whyNow: lead.whyNow === null ? null : BENIGN,
          })),
        }),
        cdnUrl: params.cdnUrl,
        given: [params.appUrl, params.unsubscribeUrl, ...leads.map(({ source }) => source)],
        typed: leads.flatMap(({ name, url, whyNow }) =>
          [name, whyNow, url].filter((value) => value !== null).map(onOneLine),
        ),
        subject: [String(params.count)],
      };
    }),
);

function escaped(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function occurrences(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

describe("email renderers", () => {
  it("fill every placeholder of every template", () => {
    fc.assert(
      fc.property(TemplateCaseArb, ({ benign }) => {
        for (const part of [benign.subject, benign.html, benign.text]) {
          expect(part).not.toContain("{{");
        }
      }),
    );
  });

  it("show every value in the plain-text part as typed and every system value in the HTML as given", () => {
    fc.assert(
      fc.property(TemplateCaseArb, ({ email, cdnUrl, given, typed, subject }) => {
        for (const value of [...given, ...typed]) {
          expect(email.text).toContain(value);
        }

        for (const value of [cdnUrl, ...given]) {
          expect(email.html).toContain(value);
        }

        for (const value of subject) {
          expect(email.subject).toContain(value);
        }
      }),
    );
  });

  it("escape everything a person typed in the HTML, so no typed value adds or breaks a tag or attribute", () => {
    fc.assert(
      fc.property(TemplateCaseArb, ({ email, benign, typed }) => {
        for (const value of typed) {
          expect(email.html).toContain(escaped(value));
        }

        for (const char of STRUCTURAL) {
          expect(occurrences(email.html, char)).toBe(occurrences(benign.html, char));
        }
      }),
    );
  });

  it("end every email with the slogan footer line directly above the footer link", () => {
    fc.assert(
      fc.property(TemplateCaseArb, ({ benign }) => {
        const textParagraphs = benign.text.split("\n\n");
        const htmlAfterFooter = benign.html.slice(
          benign.html.indexOf(FOOTER_LINE) + FOOTER_LINE.length,
        );

        expect(textParagraphs.at(-2)).toBe(FOOTER_LINE);
        expect(textParagraphs.at(-1)).toMatch(/^huglead\.example \S+$/);
        expect(occurrences(benign.html, FOOTER_LINE)).toBe(1);
        expect(htmlAfterFooter).toMatch(/^<\/p><p[^>]*><a [^>]*>huglead\.example<\/a><\/p>/);
      }),
    );
  });
});

describe("renderPlanDowngradeDroppedEmail", () => {
  it("tells the owner the team stays on its plan at its price, and why", () => {
    const { text } = renderPlanDowngradeDroppedEmail(downgradeDropped);

    expect(text).toContain(
      "On August 1, 2026, team Huglead Rocketry had more members than Solo includes, so it stays " +
        "on Team at the Team price.",
    );
  });

  it("links the Billing page to schedule the downgrade again", () => {
    const email = renderPlanDowngradeDroppedEmail(downgradeDropped);

    expect(email.html).toContain('href="https://app.example/teams/huglead/billing"');
    expect(email.text).toContain("fit the team within Solo's limits and schedule it again");
  });
});

describe("renderNewLeadsEmail", () => {
  const ada: NewLead = {
    name: "Ada Invented",
    source: "Reddit",
    url: "https://forum.example/posts/1",
    whyNow: "Her trial of Orbit ends on Friday.",
  };
  const bo: NewLead = { name: "Bo Invented", source: "LinkedIn", url: null, whyNow: null };
  const params: RenderNewLeadsParams = {
    appUrl,
    cdnUrl,
    count: 1,
    leads: [ada],
    unsubscribeUrl: "https://api.example/api/email/unsubscribe/user-1?token=abc",
  };
  const rowsOf = (email: RenderedEmail): string[] => email.text.split("\n\n").slice(1, -4);

  it("gives each lead its own rows, without one for a missing why-now line or link", () => {
    const one = renderNewLeadsEmail(params);
    const many = renderNewLeadsEmail({ ...params, count: 7, leads: [ada, bo, ada] });
    const adaRows = [
      "Ada Invented",
      "Her trial of Orbit ends on Friday.",
      "On Reddit · Open the post https://forum.example/posts/1",
    ];

    expect(one.subject).toBe("1 new lead");
    expect(rowsOf(one)).toEqual([...adaRows, "Ask your assistant for today's leads."]);
    expect(many.subject).toBe("7 new leads");
    expect(rowsOf(many)).toEqual([
      ...adaRows,
      "Bo Invented",
      "On LinkedIn",
      ...adaRows,
      "And 4 more",
      "Ask your assistant for today's leads.",
    ]);
    expect(many.html).not.toMatch(/<p[^>]*><\/p>/);
  });

  it("ends with the link that turns it off, directly above the shared footer", () => {
    expect(renderNewLeadsEmail(params).text.split("\n\n").at(-4)).toBe(
      `Turn off this email ${params.unsubscribeUrl}`,
    );
  });
});
