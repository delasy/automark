import { describe, expect, it } from "vitest";
import {
  authStorageStatePath,
  e2e,
  e2eBaseOrganizationSlug,
} from "../../src/constants/e2e.constant.js";

describe("e2e fixture names", () => {
  it("gives every test user its own storage state file and base organization slug", () => {
    const indexes = e2e.TEST_USERS.map((_user, index) => index);
    const paths = indexes.map(authStorageStatePath);
    const slugs = indexes.map(e2eBaseOrganizationSlug);

    expect(new Set(paths).size).toBe(indexes.length);
    expect(new Set(slugs).size).toBe(indexes.length);

    for (const path of paths) {
      expect(path.startsWith(`${e2e.AUTH_STORAGE_STATE_DIR}/`), path).toBe(true);
    }

    for (const slug of slugs) {
      expect(slug.startsWith(`${e2e.BASE_ORGANIZATION_SLUG_PREFIX}-`), slug).toBe(true);
    }
  });
});
