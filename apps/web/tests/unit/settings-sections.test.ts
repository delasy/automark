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

function openSections(viewer: Viewer): Array<[string, string[]]> {
  return openSettingsGroups(viewer).map(({ label, sections }) => [
    label,
    sections.map((section) => section.label),
  ]);
}

describe("openSettingsGroups", () => {
  it.each<[string, Viewer, string[]]>([
    ["the owner", paidOwner, ["General", "Members", "Billing"]],
    ["an admin", admin, ["General", "Members", "Billing"]],
    ["a member, without billing", member, ["General", "Members"]],
    [
      "the owner after the plan ended",
      { ...paidOwner, ...ended },
      ["General", "Members", "Billing"],
    ],
    [
      "the owner before the first payment, without members",
      { ...paidOwner, ...ended, onboardingRequired: true },
      ["General", "Billing"],
    ],
  ])("lists what opens for %s, and no group without sections", (_viewer, viewer, sections) => {
    expect(openSections(viewer)).toEqual([["Organization", sections]]);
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
