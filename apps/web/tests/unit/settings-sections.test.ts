import { routes } from "@huglead/shared/constants";
import { describe, expect, it } from "vitest";
import { isSettingsPath, openSettingsGroups } from "../../src/lib/settings-sections";

type Viewer = Parameters<typeof openSettingsGroups>[0];

const paidOwner: Viewer = {
  accessState: "normal",
  onboardingRequired: false,
  viewerRole: "owner",
};
const admin: Viewer = { ...paidOwner, viewerRole: "admin" };
const member: Viewer = { ...paidOwner, viewerRole: "member" };
const ended: Pick<Viewer, "accessState"> = { accessState: "restricted" };

function openSections(viewer: Viewer): Array<[string | null, string[]]> {
  return openSettingsGroups(viewer).map(({ label, sections }) => [
    label,
    sections.map((section) => section.label),
  ]);
}

const ORGANIZATION = "Organization settings";
const FINDING_LEADS: [string, string[]] = [
  "Finding leads",
  [
    "Company profile",
    "Social accounts",
    "Goals",
    "Messages",
    "Targeting",
    "Signals and keywords",
    "Competitors",
  ],
];

describe("openSettingsGroups", () => {
  it.each<[string, Viewer, string[]]>([
    ["the owner", paidOwner, [ORGANIZATION, "Members", "Billing"]],
    ["an admin", admin, [ORGANIZATION, "Members", "Billing"]],
    ["a member, without billing", member, [ORGANIZATION, "Members"]],
    [
      "the owner after the plan ended",
      { ...paidOwner, ...ended },
      [ORGANIZATION, "Members", "Billing"],
    ],
  ])("lists what opens for %s", (_viewer, viewer, sections) => {
    expect(openSections(viewer)).toEqual([[null, sections], FINDING_LEADS]);
  });

  it("lists nothing but the organization itself before the first payment", () => {
    const unpaidOwner: Viewer = { ...paidOwner, ...ended, onboardingRequired: true };

    expect(openSections(unpaidOwner)).toEqual([[null, [ORGANIZATION]]]);
  });

  it.each<[string, Viewer]>([
    ["an admin", { ...admin, ...ended }],
    ["a member", { ...member, ...ended }],
  ])("lists nothing for %s after the plan ended", (_viewer, viewer) => {
    expect(openSections(viewer)).toEqual([]);
  });

  it("gives every section its own address inside the organization's settings", () => {
    const hrefs = openSettingsGroups(paidOwner).flatMap(({ sections }) =>
      sections.map(({ href }) => href("acme")),
    );

    expect(new Set(hrefs).size).toBe(hrefs.length);
    expect(hrefs.every((href) => isSettingsPath(href, "acme"))).toBe(true);
  });
});

describe("isSettingsPath", () => {
  it("covers the organization's settings and every page below them, and nothing else", () => {
    expect(isSettingsPath(routes.organizationSettings("acme"), "acme")).toBe(true);
    expect(isSettingsPath(routes.organizationBilling("acme"), "acme")).toBe(true);
    expect(isSettingsPath(routes.organizationHome("acme"), "acme")).toBe(false);
    expect(isSettingsPath(routes.organizationHome("settings"), "settings")).toBe(false);
    expect(isSettingsPath(routes.organizationSettings("acme-2"), "acme")).toBe(false);
    expect(isSettingsPath(routes.account, "acme")).toBe(false);
  });
});
