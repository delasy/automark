import { authStorageStatePath, e2e, type E2ETestUser } from "@huglead/shared/constants";
import { test as base, request, type APIRequestContext } from "@playwright/test";
import { apiBaseUrl, webOrigin } from "./ports";
import { seedConsentCookie } from "./support/consent";

export { apiBaseUrl, webOrigin } from "./ports";

interface Fixtures {
  apiRequest: APIRequestContext;
  guestRequest: APIRequestContext;
  restoresSession: void;
  seedConsent: boolean;
  signsOut: boolean;
  testUser: E2ETestUser;
}

const HIDE_DEVTOOLS_SCRIPT = `
  (() => {
    const install = () => {
      if (document.getElementById("e2e-hide-devtools")) return;
      const style = document.createElement("style");
      style.id = "e2e-hide-devtools";
      style.textContent = ".tsqd-parent-container { display: none !important; } nextjs-portal { display: none !important; }";
      (document.head ?? document.documentElement).appendChild(style);
    };
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", install);
    } else {
      install();
    }
  })();
`;

function pickUserIndex(parallelIndex: number): number {
  return parallelIndex % e2e.TEST_USERS.length;
}

function pickUser(parallelIndex: number): E2ETestUser {
  const idx = pickUserIndex(parallelIndex);
  const user = e2e.TEST_USERS[idx];

  if (!user) {
    throw new Error(`No test user at index ${idx}`);
  }

  return user;
}

async function restoreStorageState(parallelIndex: number): Promise<void> {
  const idx = pickUserIndex(parallelIndex);
  const user = pickUser(parallelIndex);

  const ctx = await request.newContext({
    baseURL: apiBaseUrl,
    extraHTTPHeaders: { Origin: webOrigin },
  });

  try {
    const res = await ctx.post("/api/auth/sign-in/email", {
      data: { email: user.email, password: user.password },
    });

    if (!res.ok()) {
      const body = await res.text();
      throw new Error(`Restoring the storage state failed with status ${res.status()}: ${body}`);
    }

    await ctx.storageState({ path: authStorageStatePath(idx) });
  } finally {
    await ctx.dispose();
  }
}

export const test = base.extend<Fixtures>({
  seedConsent: [true, { option: true }],
  signsOut: [false, { option: true }],
  restoresSession: [
    async ({ signsOut }, use, testInfo) => {
      await use();

      if (signsOut) {
        await restoreStorageState(testInfo.parallelIndex);
      }
    },
    { auto: true },
  ],
  context: async ({ context, seedConsent }, use) => {
    if (seedConsent) {
      await seedConsentCookie(context);
    }

    await use(context);
  },
  page: async ({ page }, use) => {
    await page.addInitScript(HIDE_DEVTOOLS_SCRIPT);
    await use(page);
  },
  storageState: async ({}, use, testInfo) => {
    await use(authStorageStatePath(pickUserIndex(testInfo.parallelIndex)));
  },
  testUser: async ({}, use, testInfo) => {
    await use(pickUser(testInfo.parallelIndex));
  },
  apiRequest: async ({ storageState }, use) => {
    const ctx = await request.newContext({
      baseURL: apiBaseUrl,
      extraHTTPHeaders: {
        Origin: webOrigin,
        [e2e.ORGANIZATION_FIXTURE_ACCESS_HEADER]: e2e.ORGANIZATION_FIXTURE_ACCESS_VALUE,
      },
      storageState: typeof storageState === "string" ? storageState : undefined,
    });

    try {
      await use(ctx);
    } finally {
      await ctx.dispose();
    }
  },
  guestRequest: async ({}, use) => {
    const ctx = await request.newContext({
      baseURL: webOrigin,
      storageState: { cookies: [], origins: [] },
    });

    try {
      await use(ctx);
    } finally {
      await ctx.dispose();
    }
  },
});

export { expect } from "@playwright/test";
