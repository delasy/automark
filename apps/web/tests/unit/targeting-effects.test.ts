import type { ProductDto } from "@huglead/shared/dtos";
import { describe, expect, it } from "vitest";
import type { TargetingChanges } from "../../src/lib/targeting-draft";
import { targetingEffects } from "../../src/lib/targeting-effects";
import { productFixture } from "../support/product-fixture";

const WATCHED = {
  domain: null,
  linkedinUrl: "https://linkedin.com/company/globex",
  name: "Globex",
  xHandle: null,
};
const FOLLOWED = { domain: null, linkedinUrl: null, name: "Hooli", xHandle: "hooli" };
const UNKNOWN = { domain: "initech.example", linkedinUrl: null, name: "Initech", xHandle: null };

const OLD_ONBOARDING = productFixture({
  offer: "Reminds late payers",
  onboardingStep: null,
  status: "ready",
  trackedEvents: ["funding"],
});
const TARGETED: ProductDto = {
  ...OLD_ONBOARDING,
  competitors: [WATCHED, UNKNOWN],
  exclusions: ["Students"],
  keywords: ["late invoice"],
  targetTitles: ["Owner"],
  trackedEvents: ["job_change", "job_opening"],
};

function effects(product: ProductDto, changes: TargetingChanges | null, isLapsed = false): string {
  return targetingEffects({ changes, isLapsed, product }).join("\n");
}

describe("targetingEffects of targets and exclusions", () => {
  it("tells an organization that never chose what its first targets change, and nothing more", () => {
    expect(effects(OLD_ONBOARDING, { targetTitles: ["Owner"] })).toMatch(
      /^New leads have to fit\.\nThe leads already in your list stay\.\n.*that brought leads keep running.*usually within about 10 minutes\.$/u,
    );
  });

  it("adds what comes back, what stays and what starts over once there is more", () => {
    const text = effects(TARGETED, { targetIndustries: ["Design"] });

    expect(text).toContain("hidden and fit now come back");
    expect(text).toContain("Your keywords and competitors stay.");
    expect(text).toContain("start over with the new targets: New job, Job opening.");
  });

  it("does not ask new leads to fit once no target is left", () => {
    const text = effects(TARGETED, { targetTitles: [] });

    expect(text).toContain("Anyone who shows a need");
    expect(text).not.toContain("have to fit");
    expect(text).toContain("The leads already in your list stay.");
  });

  it("promises no new searches for other words to skip", () => {
    const added = effects(OLD_ONBOARDING, { exclusions: ["Students"] });
    const removed = effects(TARGETED, { exclusions: [] });

    expect(added).toMatch(/words you added are skipped.*\n.*list stay/u);
    expect(removed).toMatch(/no longer rule anyone out.*\n.*come back/u);
    expect(added + removed).not.toMatch(/10 minutes|Searches/u);
  });

  it("brings nobody back who was skipped before there were targets", () => {
    const product = { ...OLD_ONBOARDING, exclusions: ["Students"] };

    expect(effects(product, { exclusions: [] })).not.toContain("come back");
  });
});

describe("targetingEffects of buying moments", () => {
  it("names what starts and what stops", () => {
    expect(effects(TARGETED, { trackedEvents: ["funding", "job_opening"] })).toBe(
      "Huglead starts looking for: Funding.\nHuglead stops looking for: New job.",
    );
  });

  it("warns about hiring news while the choice may never have been made", () => {
    const hiringNews = /news about companies that are hiring only while/u;

    expect(effects(OLD_ONBOARDING, { trackedEvents: ["funding", "job_change"] })).toMatch(
      hiringNews,
    );
    expect(effects(OLD_ONBOARDING, { trackedEvents: [] })).toMatch(hiringNews);
    expect(effects(OLD_ONBOARDING, { trackedEvents: ["funding", "hiring_surge"] })).not.toMatch(
      hiringNews,
    );
    expect(effects(TARGETED, { trackedEvents: [] })).not.toMatch(hiringNews);
  });
});

describe("targetingEffects of keywords and competitors", () => {
  it("names only the kind of change there is", () => {
    expect(effects(TARGETED, { keywords: ["late invoice", "unpaid bill"] })).toMatch(
      /^Searches for the keywords you added start.*as long as there is room\.$/u,
    );
    expect(effects(TARGETED, { keywords: [] })).toBe("Searches for the keywords you removed stop.");
    expect(effects(TARGETED, { competitors: [UNKNOWN] })).toMatch(/^Huglead stops watching/u);
    expect(effects({ ...TARGETED, competitors: [FOLLOWED] }, { competitors: [] })).toMatch(
      /^Huglead stops watching/u,
    );
  });

  it("stops watching nobody when a competitor only gets a page or an account", () => {
    const linked = { ...FOLLOWED, linkedinUrl: "https://linkedin.com/company/hooli" };
    const followed = { ...WATCHED, xHandle: "globex" };

    expect(effects({ ...TARGETED, competitors: [FOLLOWED] }, { competitors: [linked] })).toBe(
      "Huglead starts watching who engages with the LinkedIn pages you added.",
    );
    expect(effects({ ...TARGETED, competitors: [WATCHED] }, { competitors: [followed] })).toBe(
      "Huglead starts watching who follows the X accounts you added.",
    );
  });

  it("does not promise to watch a company without a page", () => {
    const text = effects(OLD_ONBOARDING, { competitors: [UNKNOWN] });

    expect(text).toContain("can't watch: Initech.");
    expect(text).not.toContain("starts watching");
    expect(effects(TARGETED, { competitors: [WATCHED] })).toBe("");
    expect(effects(OLD_ONBOARDING, { competitors: [WATCHED] })).toBe(
      "Huglead starts watching who engages with the LinkedIn pages you added.",
    );
  });
});

describe("targetingEffects without a running search", () => {
  it("is silent without a change", () => {
    expect(effects(TARGETED, null)).toBe("");
    expect(effects(TARGETED, null, true)).toBe("");
  });

  it("promises nothing while Huglead isn't looking for leads", () => {
    const changes = { competitors: [WATCHED], keywords: [], targetTitles: ["Chef"] };

    expect(effects(TARGETED, changes, true)).toBe("");
    expect(effects({ ...TARGETED, status: "paused" }, changes)).toBe("");
  });

  it("still says who can't be watched", () => {
    const changes = { competitors: [UNKNOWN] };

    expect(effects(OLD_ONBOARDING, changes, true)).toBe(
      "Without a LinkedIn page or an X account, Huglead can't watch: Initech. Add one in the list.",
    );
  });
});
