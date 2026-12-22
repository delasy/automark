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

const FAKE_TURNSTILE_TOKEN_PREFIX = "e2e-turnstile-token-";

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

      const fake = {
        remove: (widgetId: string) => {
          if (state.waiting?.widgetId === widgetId) {
            state.waiting = null;
          }
        },
        render: (_container: string | HTMLElement, params?: Turnstile.RenderParameters) => {
          rendered += 1;
          const widgetId = `fake-widget-${String(rendered)}`;
          const callback: TokenCallback = (token) => params?.callback?.(token);

          if (onDemand) {
            state.waiting = { callback, widgetId };
            return widgetId;
          }

          const token = state.issue();

          window.setTimeout(() => callback(token), 0);

          return widgetId;
        },
        reset: () => undefined,
      };

      Object.defineProperty(window, "turnstile", { configurable: true, value: fake });
    },
    { onDemand: issue === "on-demand", prefix: FAKE_TURNSTILE_TOKEN_PREFIX },
  );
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
