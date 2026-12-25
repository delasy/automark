import { httpStatus } from "@huglead/shared/constants";
import type { Page } from "@playwright/test";
import { e2eCdnUrl } from "../web-servers";

const R2_STORAGE_GLOB = "https://*.r2.cloudflarestorage.com/**";

export const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

export async function stubR2Storage(page: Page): Promise<void> {
  await page.route(R2_STORAGE_GLOB, async (route) => {
    const method = route.request().method();

    if (method === "OPTIONS") {
      await route.fulfill({
        status: httpStatus.NO_CONTENT,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "PUT, GET",
          "access-control-allow-headers": "*",
        },
      });

      return;
    }

    if (method === "PUT") {
      await route.fulfill({
        status: httpStatus.OK,
        headers: { "access-control-allow-origin": "*" },
      });

      return;
    }

    await route.fulfill({
      status: httpStatus.OK,
      contentType: "image/png",
      body: PNG_1X1,
      headers: { "access-control-allow-origin": "*" },
    });
  });
}

export async function stubCdnLogos(page: Page): Promise<void> {
  await page.route(`${e2eCdnUrl}/logos/**`, (route) =>
    route.fulfill({ status: httpStatus.OK, contentType: "image/png", body: PNG_1X1 }),
  );
}
