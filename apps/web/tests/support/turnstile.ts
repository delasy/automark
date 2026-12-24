import type { Page } from "@playwright/test";

type TokenCallback = (token: string) => void;

interface WaitingWidget {
  callback: TokenCallback;
  widgetId: string;
}

interface FakeTurnstileState {
  issue: () => string;
  waiting: WaitingWidget | null;
}

declare global {
  interface Window {
    __fakeTurnstile?: FakeTurnstileState;
  }
}

type FakeTurnstileIssue = "on-demand" | "on-render";

export const TURNSTILE_LOAD_ERROR =
  "Couldn't load the human check. Turn off any ad blocker, then reload the page.";
export const TURNSTILE_URL = "https://challenges.cloudflare.com/**";

const FAKE_TURNSTILE_TOKEN_PREFIX = "e2e-turnstile-token-";
const CAPTCHA_HEADER = "x-captcha-response";

export function fakeTurnstileToken(widget: number): string {
  return `${FAKE_TURNSTILE_TOKEN_PREFIX}${String(widget)}`;
}

export async function installFakeTurnstile(
  page: Page,
  issue: FakeTurnstileIssue = "on-render",
): Promise<void> {
  await page.addInitScript(
    ({ onDemand, prefix }) => {
      let issued = 0;
      const state: FakeTurnstileState = {
        issue: () => {
          issued += 1;
          return `${prefix}${String(issued)}`;
        },
        waiting: null,
      };
      window.__fakeTurnstile = state;
      let rendered = 0;
      const callbacks = new Map<string, TokenCallback>();

      const issueTo = (widgetId: string, callback: TokenCallback) => {
        if (onDemand) {
          state.waiting = { callback, widgetId };
          return;
        }

        const token = state.issue();

        window.setTimeout(() => callback(token), 0);
      };

      const fake = {
        remove: (widgetId: string) => {
          callbacks.delete(widgetId);

          if (state.waiting?.widgetId === widgetId) {
            state.waiting = null;
          }
        },
        render: (_container: string | HTMLElement, params?: Turnstile.RenderParameters) => {
          rendered += 1;
          const widgetId = `fake-widget-${String(rendered)}`;
          const callback: TokenCallback = (token) => params?.callback?.(token);

          callbacks.set(widgetId, callback);
          issueTo(widgetId, callback);

          return widgetId;
        },
        reset: (widgetId: string) => {
          const callback = callbacks.get(widgetId);

          if (callback !== undefined) {
            issueTo(widgetId, callback);
          }
        },
      };

      Object.defineProperty(window, "turnstile", { configurable: true, value: fake });
    },
    { onDemand: issue === "on-demand", prefix: FAKE_TURNSTILE_TOKEN_PREFIX },
  );
}

export function recordCaptchas(page: Page, apiPath: string): Array<string | null> {
  const captchas: Array<string | null> = [];

  page.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname === apiPath) {
      captchas.push(request.headers()[CAPTCHA_HEADER] ?? null);
    }
  });

  return captchas;
}

export async function issueTurnstileToken(page: Page): Promise<string> {
  return page.evaluate(() => {
    const state = window.__fakeTurnstile;
    const waiting = state?.waiting ?? null;

    if (state === undefined || waiting === null) {
      throw new Error("no stand-in Turnstile widget is waiting for a token");
    }

    const token = state.issue();

    state.waiting = null;
    waiting.callback(token);

    return token;
  });
}
