import { emails, MCP_URL, routes, SETUP_GUIDE_URL } from "@huglead/shared/constants";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadTools } from "../../../src/engine/tools/registry.js";
import { setupTools } from "../../../src/mcp/setup/setup-tools.js";

const { origin, pathname } = new URL(SETUP_GUIDE_URL);
const guide = readFileSync(new URL(`../../../../web/public${pathname}`, import.meta.url), "utf8");

function namedIn(pattern: RegExp): string[] {
  return [...new Set(guide.match(pattern))].toSorted();
}

describe("the public setup guide", () => {
  it("names every tool that works before payment, and no other one", async () => {
    const toolNames = (await loadTools()).map(({ name }) => name);
    const usable = [...setupTools.keys()].toSorted();

    expect(toolNames).toEqual(expect.arrayContaining(usable));
    expect(namedIn(/\b(?:confirm|get|list|manage|record|set|update)_[a-z_]+/gu)).toEqual(usable);
  });

  it("sends agents and people to addresses that exist", () => {
    const paths = [routes.connect, routes.onboardingNewOrganization, routes.pricing];

    expect(namedIn(/https:\/\/[a-z./?=]+[a-z]/gu)).toEqual(
      [MCP_URL, ...paths.map((path) => `${origin}${path}`)].toSorted(),
    );
    expect(guide).toContain(emails.support);
  });
});
