import { isPossibleOrganizationSlug } from "@huglead/shared/validators";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const APP_DIR = fileURLToPath(new URL("../../src/app/", import.meta.url));
const NON_SEGMENT_PREFIXES: readonly string[] = ["(", "[", "_", "@", "."];

function isRouteGroup(name: string): boolean {
  return name.startsWith("(") && name.endsWith(")") && !name.startsWith("(.");
}

function isFixedSegment(name: string): boolean {
  return !NON_SEGMENT_PREFIXES.some((prefix) => name.startsWith(prefix));
}

async function topLevelSegments(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const folders = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  const grouped = await Promise.all(
    folders.filter(isRouteGroup).map((group) => topLevelSegments(path.join(dir, group))),
  );

  return [...folders.filter(isFixedSegment), ...grouped.flat()];
}

describe("reserved organization slugs", () => {
  it("reserves every top-level route folder, so no organization can register a slug the app already serves", async () => {
    const segments = await topLevelSegments(APP_DIR);

    expect(
      segments.filter(isPossibleOrganizationSlug).toSorted(),
      "add each to reservedOrganizationSlugs in packages/shared/src/constants/organization.constant.ts",
    ).toEqual([]);
  });
});
