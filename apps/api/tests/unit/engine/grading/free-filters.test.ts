import type { SignalKind } from "@huglead/db";
import { describe, expect, it } from "vitest";
import {
  type FilterableSignal,
  type FilterProfile,
  findFilterReason,
} from "../../../../src/engine/grading/free-filters.js";
import { NO_TARGETS } from "../../../helpers/targets.js";

const POSTED_AFTER = new Date("2026-12-10T12:00:00.000Z");

const signal: FilterableSignal = {
  authorHeadline: null,
  authorMemberUrl: null,
  authorName: null,
  authorProfileUrl: null,
  companyDomain: null,
  companyName: null,
  kind: "asking",
  postedAt: POSTED_AFTER,
  source: "reddit",
  text: "Which tracker starts fast on an old laptop",
};

const product: FilterProfile = {
  name: "Nova Desk",
  url: "https://www.novadesk.example/pricing",
  competitors: [
    { name: "Rival", domain: "rival", linkedinUrl: null, xHandle: null },
    { name: "Heron", domain: null, linkedinUrl: null, xHandle: null },
    {
      name: "Orbit",
      domain: "https://www.orbit.example",
      linkedinUrl: "https://www.linkedin.com/company/Orbit/",
      xHandle: "orbit_hq",
    },
  ],
  exclusions: ["art", "Job Board", "!"],
  ownPeople: {
    companyNames: ["Nova Desk", "nova_desk"],
    peopleNames: new Set(["ash example"]),
    profileUrls: new Set(["https://linkedin.com/in/ACoAAExampleAsh", "https://x.com/nova_desk"]),
  },
  ...NO_TARGETS,
};

const JOB_AD_BODY = "You greet the guests and keep the till in order. ".repeat(25);

function jobAd(headline: string, end = ""): string {
  return `${headline}\n\nLocation: Leeds\nType: part-time\nSalary: 32k\n\n${JOB_AD_BODY}\n\n${end}`;
}

function reasonFor(
  data: Partial<FilterableSignal>,
  profile: Partial<FilterProfile> = {},
  gradedKind?: SignalKind,
) {
  return findFilterReason(
    { ...signal, ...data },
    { ...product, ...profile },
    POSTED_AFTER,
    gradedKind,
  );
}

describe("findFilterReason", () => {
  it("keeps a signal of exactly the oldest age and filters an older one first of all", () => {
    expect(reasonFor({})).toBeNull();
    expect(
      reasonFor({ postedAt: new Date(POSTED_AFTER.getTime() - 1), companyName: "Nova Desk" }),
    ).toBe("too_old");
  });

  it.each<Partial<FilterableSignal>>([
    { companyDomain: "novadesk.example" },
    { companyDomain: "https://careers.NovaDesk.example/jobs" },
    { companyName: "NOVA desk" },
    { authorHeadline: "Engineer | Head of Sales at Nova Desk" },
  ])("filters the product's own company: %j", (data) => {
    expect(reasonFor(data)).toBe("own_company");
  });

  it.each<Partial<FilterableSignal>>([
    { authorProfileUrl: "https://twitter.com/Nova_Desk" },
    { authorMemberUrl: "https://linkedin.com/in/ACoAAExampleAsh" },
    { kind: "engaging", authorName: "Ash  Example" },
    { kind: "engaging_own", authorName: "ASH EXAMPLE" },
    { kind: "engaging_own", companyName: "Nova Desk, Inc." },
    { kind: "engaging_own", authorHeadline: "Building Nova Desk | Runner" },
    { kind: "engaging_own", authorHeadline: "Co-founder of Nova Desk" },
    { kind: "engaging_own", authorHeadline: "Runner, Nova Desk" },
    { kind: "engaging_own", authorHeadline: "making notes stick @nova_desk" },
  ])("filters the founder, the members and the colleagues: %j", (data) => {
    expect(reasonFor(data)).toBe("own_company");
  });

  it.each<Partial<FilterableSignal>>([
    { kind: "asking", authorName: "Ash Example" },
    { kind: "engaging_own", authorName: "Ash" },
    { kind: "engaging_own", companyName: "Nova" },
    { kind: "engaging_own", authorHeadline: "Formerly at Nova Desk" },
    { kind: "engaging_own", authorHeadline: "Using Nova Desk every day" },
    { kind: "engaging", authorHeadline: "Building Nova Desk" },
  ])("keeps someone who only shares a name or used to be there: %j", (data) => {
    expect(reasonFor(data)).toBeNull();
  });

  it("holds only their own words against someone who commented on the founder's post", () => {
    const own = (words: string, post: string): Partial<FilterableSignal> => ({
      kind: "engaging_own",
      text: `Commented on your LinkedIn post\n\n${words}\n\nYour post: ${post}`,
    });
    const promotion = "Use my code TERN at www.tern.example";

    expect(reasonFor(own("Congrats", promotion))).toBeNull();
    expect(reasonFor(own("Congrats", "Modern art"))).toBeNull();
    expect(reasonFor(own(promotion, "Hello"))).toBe("vendor_promotion");
    expect(reasonFor(own("I sell art", "Hello"))).toBe("excluded_word");
  });

  it("goes by the name alone for a product without a website", () => {
    expect(reasonFor({ companyName: "Nova Desk" }, { url: null })).toBe("own_company");
    expect(reasonFor({ companyDomain: "novadesk.example" }, { url: null })).toBeNull();
  });

  it.each<Partial<FilterableSignal>>([
    { companyDomain: "app.orbit.example" },
    { companyName: "orbit" },
    { companyName: "Rival" },
    { companyName: "Heron" },
    { authorHeadline: "Building things · CTO @Orbit" },
    { authorHeadline: "Former teacher, now at ORBIT" },
    { authorProfileUrl: "https://de.linkedin.com/company/orbit" },
    { authorProfileUrl: "https://x.com/Orbit_HQ" },
  ])("filters a competitor's employee: %j", (data) => {
    expect(reasonFor(data)).toBe("competitor_employee");
  });

  it.each<Partial<FilterableSignal>>([
    { companyDomain: "notorbit.example" },
    { companyDomain: "rival" },
    { companyName: "Orbit Labs" },
    { authorHeadline: "Former sales lead at Orbit | CEO at Nova" },
    { authorHeadline: "ex-Orbit, previously at Rival" },
    { authorHeadline: "Orbit power user at Orbital" },
    { authorHeadline: "Looking at Orbit" },
    { authorHeadline: "Founder looking at Orbit" },
    { authorHeadline: "Fan of @Orbit" },
    { authorHeadline: "Engineer using @Orbit" },
    { authorProfileUrl: "https://linkedin.com/company/orbital" },
    { authorProfileUrl: "https://x.com/orbit_hq_fans" },
    { authorProfileUrl: "orbit" },
  ])("keeps someone who only looks related: %j", (data) => {
    expect(reasonFor(data)).toBeNull();
  });

  it("matches no one by a name without letters or by a URL without a domain", () => {
    expect(
      reasonFor(
        { authorHeadline: "Lead at Tern", companyDomain: "tern.example", companyName: "—" },
        { name: "?!", url: "https://localhost" },
      ),
    ).toBeNull();
  });

  it.each<Partial<FilterableSignal>>([
    { text: "Looking for ART supplies" },
    { text: "We run a job-board for nurses" },
    { authorHeadline: "Art director" },
    { companyName: "Tern Job Board" },
    { companyName: "Job Board Ltd" },
  ])("filters an excluded word or phrase: %j", (data) => {
    expect(reasonFor(data)).toBe("excluded_word");
  });

  it("filters an excluded company website, once the product has targets", () => {
    const exclusions = ["https://www.tern.example/"];
    const targetIndustries = ["Software"];
    const data = { companyDomain: "tern.example" };

    expect(reasonFor(data, { exclusions, targetIndustries })).toBe("excluded_word");
    expect(reasonFor(data, { exclusions })).toBeNull();
    expect(
      reasonFor({ companyDomain: "tern-labs.example" }, { exclusions, targetIndustries }),
    ).toBeNull();
  });

  it.each<[string, Partial<FilterableSignal>]>([
    ["Acme, Inc.", { text: "We left Acme Inc last year and miss nothing" }],
    ["Acme, Inc.", { authorHeadline: "Head of operations at ACME" }],
    ["Acme, Inc.", { authorHeadline: "Speaker | Engineer @ Acme, Berlin" }],
    ["Big corp", { authorHeadline: "Engineer at Big" }],
    ["Acme, Inc.", { companyName: "Acme LLC" }],
    ["Acme, Inc.", { companyName: "Acme" }],
    ["Acme Inc", { companyName: "Acme, Inc." }],
    ["acme inc", { companyName: "Acme" }],
    ["Acme Robotics Co., Ltd.", { authorHeadline: "Head of sales at Acme Robotics" }],
    ["Acme GmbH & Co. KG", { companyName: "Acme" }],
    ["Acme Pty Ltd", { companyName: "Acme" }],
    ["Acme S.A.", { companyName: "Acme" }],
    ["Acme A/S", { companyName: "Acme" }],
    ["Acme Limited", { companyName: "Acme" }],
    ["On AG", { companyName: "On" }],
    ["On AG", { companyName: "On Inc." }],
    ["HP, Inc.", { companyName: "HP" }],
  ])("filters the excluded company %j without its legal form: %j", (exclusion, data) => {
    expect(reasonFor(data, { exclusions: [exclusion] })).toBe("excluded_word");
  });

  it.each<[string, Partial<FilterableSignal>]>([
    ["Acme, Inc.", { companyName: "Acmetic Inc" }],
    ["Acme, Inc.", { text: "We left Acme last year and miss nothing" }],
    ["Acme, Inc.", { authorHeadline: "Former head of operations at Acme" }],
    ["Big corp", { text: "A big team with a big problem" }],
    ["Big corp", { authorHeadline: "Engineer at big data startups" }],
    ["Big corp", { companyName: "Big Data Labs" }],
    ["Target Corp", { text: "We missed our target again" }],
    ["—", { authorHeadline: "Look what I work at" }],
    ["Acme, Inc.", { text: "Which tracker works for a company like Tern Inc" }],
    ["Acme Robotics Ltd", { companyName: "Acme Ltd" }],
    ["Acme Inc Germany", { companyName: "Acme" }],
    ["Co., Ltd.", { text: "My co founder needs a tracker" }],
    ["Co., Ltd.", { companyName: "Tern Co" }],
    ["AB, Inc.", { text: "Which tracker is good for an ab test" }],
    ["— Inc.", { companyName: "—" }],
    ["On AG", { text: "On Monday I start on an old laptop" }],
    ["On AG", { companyName: "Based On Trust" }],
    ["The Co.", { text: "Which tracker has the best price" }],
    ["X Corp", { text: "I posted this on X as well" }],
    ["large corporation", { text: "A tracker for a large team" }],
    ["time limited", { text: "No time to try them all" }],
  ])("keeps someone the exclusion %j does not name: %j", (exclusion, data) => {
    expect(reasonFor(data, { exclusions: [exclusion] })).toBeNull();
  });

  it("does not find an excluded phrase across two fields or with a word in between", () => {
    expect(reasonFor({ text: "Hate this job", authorHeadline: "Board member" })).toBeNull();
    expect(reasonFor({ text: "This job needs a board" })).toBeNull();
  });

  it.each<Partial<FilterableSignal>>([
    { text: "Try our tracker, DM us!" },
    { text: "Check out our tracker: https://tern.example" },
    { kind: "engaging", text: "Use my code TERN at www.tern.example" },
  ])("filters a vendor promoting itself: %j", (data) => {
    expect(reasonFor(data)).toBe("vendor_promotion");
  });

  it.each<Partial<FilterableSignal>>([
    { text: "Try our tracker" },
    { text: "Try our tracker, then try our app" },
    { text: "Is there a tracker that says more than try our app or DM us?" },
    { text: "My notes: https://tern.example" },
    { kind: "launch", text: "Try our tracker, DM us!" },
  ])("keeps what is not plainly a promotion: %j", (data) => {
    expect(reasonFor(data)).toBeNull();
  });

  it.each<Partial<FilterableSignal>>([
    { text: jobAd("**\\[HIRING\\] Bookkeeper for a small bakery**") },
    { text: jobAd("[For Hire] Illustrator for book covers") },
    { text: jobAd("Remote job: accountant", "Must have: experience with accounting software") },
    {
      source: "linkedin",
      kind: "describing",
      text: jobAd("🚀 𝗪𝗲'𝗿𝗲 𝗵𝗶𝗿𝗶𝗻𝗴: 𝗔𝗰𝗰𝗼𝘂𝗻𝘁𝗮𝗻𝘁", "Apply: https://jobs.example/?role=1"),
    },
    { source: "x", kind: "complaining", text: jobAd("hiring: barista in porto") },
  ])("filters a job ad: %j", (data) => {
    expect(reasonFor(data)).toBe("job_ad");
  });

  it.each([
    "What do you use to post this everywhere?",
    "I paste this into five job boards every Monday.",
    "We would pay for software that writes a better one.",
    "Looking for a platform that posts this to every board.",
  ])("keeps someone who pastes a whole job ad and adds: %s", (words) => {
    expect(reasonFor({ text: jobAd("[Hiring] Nurse in Leeds", words) })).toBeNull();
  });

  it.each<Partial<FilterableSignal>>([
    {
      text: "We are hiring a driver and our ad says to send your CV to jobs@brindle.example. 300 emails in a week and I sort them by hand. I need an applicant tracker that reads a mailbox.",
    },
    {
      text: "I need software that writes better job ads. We are hiring a nurse and this one gets no replies:\n\nLocation: Leeds\nSalary: 32k\nExperience: 2 years",
    },
    { text: "[Hiring] posts never answer me. I need an app that tracks my applications." },
    {
      text: "Hiring: nurse\n\nLocation: Leeds\nSalary: 32k\nExperience: 2 years\n\nHow to automate this. Same text, five sites, every Monday.",
    },
    { text: `[Hiring] posts bring nothing but spam.\n\n${JOB_AD_BODY}` },
    { text: `Salary: 61k\nLocation: Leeds\nExperience: 4 years\n\n${JOB_AD_BODY}` },
  ])("keeps someone who mentions a job: %j", (data) => {
    expect(reasonFor(data)).toBeNull();
  });

  it("filters what the model calls a job ad, only where nobody searched for one", () => {
    const text = jobAd("[Hiring] Bookkeeper for a small bakery");

    expect(reasonFor({}, {}, "hiring")).toBe("job_ad");
    expect(reasonFor({ source: "web", kind: "hiring", text }, {}, "hiring")).toBeNull();
    expect(reasonFor({ source: "linkedin", kind: "engaging", text }, {}, "hiring")).toBeNull();
  });
});
