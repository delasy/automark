import { routes } from "@huglead/shared/constants";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { NewLead, RenderedEmail, RenderNewLeadsParams } from "../src/index.js";
import {
  renderChangeEmailConfirmationEmail,
  renderChangeEmailVerificationEmail,
  renderEmailChangedEmail,
  renderEmailVerificationEmail,
  renderMagicLinkEmail,
  renderNewLeadsEmail,
  renderOrganizationInviteEmail,
  renderPasswordChangedEmail,
  renderPasswordResetEmail,
} from "../src/index.js";

const appUrl = "https://app.example";
const cdnUrl = "https://cdn.example";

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
const FOOTER_LINE = "Leads for your AI assistant";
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
      "organizationName",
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
      given: [params.appUrl, `${params.appUrl}${routes.connect}`, params.supportEmail],
      typed: [],
      subject: [],
    };
  }),
  fc
    .record({
      appUrl: LinkArb,
      cdnUrl: LinkArb,
      acceptUrl: LinkArb,
      organizationName: TypedArb,
      inviterName: TypedArb,
      role: fc.constantFrom("an Admin", "a Member"),
    })
    .map((params) => ({
      name: "organization invite",
      email: renderOrganizationInviteEmail(params),
      benign: renderOrganizationInviteEmail({
        ...params,
        organizationName: BENIGN,
        inviterName: BENIGN,
      }),
      cdnUrl: params.cdnUrl,
      given: [params.appUrl, params.acceptUrl, params.role],
      typed: [params.organizationName, params.inviterName],
      subject: [params.organizationName],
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
      leadsUrl: LinkArb,
      more: fc.nat({ max: 40 }),
      organizationName: StrangersTextArb,
      unsubscribeUrl: LinkArb,
    })
    .map(({ leads, more, ...urls }) => {
      const params = { ...urls, count: leads.length + more };

      return {
        name: "new leads",
        email: renderNewLeadsEmail({ ...params, leads }),
        benign: renderNewLeadsEmail({
          ...params,
          organizationName: BENIGN,
          leads: leads.map((lead) => ({
            ...lead,
            name: BENIGN,
            whyNow: lead.whyNow === null ? null : BENIGN,
          })),
        }),
        cdnUrl: params.cdnUrl,
        given: [
          params.appUrl,
          params.leadsUrl,
          params.unsubscribeUrl,
          ...leads.map(({ source }) => source),
        ],
        typed: [
          onOneLine(params.organizationName),
          ...leads.flatMap(({ name, url, whyNow }) =>
            [name, whyNow, url].filter((value) => value !== null).map(onOneLine),
          ),
        ],
        subject: [String(params.count), onOneLine(params.organizationName)],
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
        expect(textParagraphs.at(-1)).toMatch(/^huglead\.com \S+$/);
        expect(occurrences(benign.html, FOOTER_LINE)).toBe(1);
        expect(htmlAfterFooter).toMatch(/^<\/p><p[^>]*><a [^>]*>huglead\.com<\/a><\/p>/);
      }),
    );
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
    leadsUrl: "https://app.example/kilnhouse",
    organizationName: "Kilnhouse",
    unsubscribeUrl: "https://api.example/api/email/unsubscribe/user-1?token=abc",
  };
  const rowsOf = (email: RenderedEmail): string[] => email.text.split("\n\n").slice(0, -4);

  it("gives each lead its own rows, without one for a missing why-now line or link", () => {
    const one = renderNewLeadsEmail(params);
    const many = renderNewLeadsEmail({ ...params, count: 7, leads: [ada, bo, ada] });
    const button = "Open your leads https://app.example/kilnhouse";
    const adaRows = [
      "Ada Invented",
      "Her trial of Orbit ends on Friday.",
      "On Reddit · Open the link https://forum.example/posts/1",
    ];

    expect(one.subject).toBe("1 new lead for Kilnhouse");
    expect(rowsOf(one)).toEqual(["1 new lead for Kilnhouse", ...adaRows, button]);
    expect(many.subject).toBe("7 new leads for Kilnhouse");
    expect(rowsOf(many)).toEqual([
      "7 new leads for Kilnhouse",
      ...adaRows,
      "Bo Invented",
      "On LinkedIn",
      ...adaRows,
      "And 4 more",
      button,
    ]);
    expect(many.html).not.toMatch(/<p[^>]*><\/p>/);
  });

  it("ends with the link that turns it off, directly above the shared footer", () => {
    expect(renderNewLeadsEmail(params).text.split("\n\n").at(-4)).toBe(
      `Turn off this email ${params.unsubscribeUrl}`,
    );
  });
});
