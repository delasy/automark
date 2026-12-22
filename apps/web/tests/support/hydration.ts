import type { Page } from "@playwright/test";

const HYDRATION_ERROR = /Minified React error #(418|423|425)|hydrat/iu;

export function recordHydrationErrors(page: Page): string[] {
  const errors: string[] = [];

  page.on("pageerror", (error) => {
    if (HYDRATION_ERROR.test(error.message)) {
      errors.push(error.message);
    }
  });

  page.on("console", (message) => {
    if (message.type() === "error" && HYDRATION_ERROR.test(message.text())) {
      errors.push(message.text());
    }
  });

  return errors;
}
