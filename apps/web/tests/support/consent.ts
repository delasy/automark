import type { BrowserContext } from "@playwright/test";
import {
  CONSENT_COOKIE_NAME,
  FULL_CONSENT,
  serializeConsentCookieValue,
  type ConsentChoices,
} from "../../src/lib/consent";
import { webOrigin } from "../ports";

type AddCookieParam = Parameters<BrowserContext["addCookies"]>[0][number];

function consentCookieParam(value: string): AddCookieParam {
  return { name: CONSENT_COOKIE_NAME, url: webOrigin, value };
}

export async function seedConsentCookie(
  context: BrowserContext,
  choices: ConsentChoices = FULL_CONSENT,
): Promise<void> {
  await context.addCookies([consentCookieParam(serializeConsentCookieValue(choices))]);
}
