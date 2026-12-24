import type { OpenAPIHono } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import {
  isDigestOff,
  isDigestUnsubscribeToken,
  turnDigestOff,
  turnDigestOn,
} from "../engine/digest-opt-out.js";
import type { AppEnv } from "../lib/factory.js";
import { ipLimiter } from "../middlewares/limiter.middleware.js";

type PageAction = "turnOff" | "turnOn";

interface PageCopy {
  action?: PageAction;
  heading: string;
  text: string;
}

const UNSUBSCRIBE_PATH = "/api/email/unsubscribe/:userId";
const PAGE_HEADERS = { "Cache-Control": "no-store" };
const TURN_ON_BODY = "daily_email=on";

const pageButtons: Readonly<Record<PageAction, string>> = {
  turnOff: '<button type="submit">Turn it off</button>',
  turnOn:
    '<button class="quiet" type="submit" name="daily_email" value="on">Turn it back on</button>',
};

const PAGE_FONT =
  "https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&amp;display=swap";

const PAGE_LOGO = `<svg class="logo" viewBox="0 0 256 256" role="img" aria-label="Huglead">
<path d="M21 230V20H61V85.88A78 78 0 0 1 177 154A20 20 0 0 1 137 154A38 38 0 0 0 61 154V230ZM235 78V154A78 78 0 0 1 79 154A20 20 0 0 1 119 154A38 38 0 0 0 195 154V78Z"/>
</svg>`;

const PAGE_STYLE = `
:root {
  color-scheme: light;
  --accent: #1656f0;
  --accent-hover: color-mix(in oklab, var(--accent), #000 13%);
  --fg: #0e1c33;
  --fg-muted: #56657e;
}
* { box-sizing: border-box; margin: 0; }
body {
  background: #f6f9ff top / 100% 1100px no-repeat
    linear-gradient(180deg, #b9d3ff 0, #dbe8ff 380px, #f1f6ff 900px, #f6f9ff 1100px);
  color: var(--fg);
  display: flex;
  flex-direction: column;
  align-items: center;
  font-family: Geist, ui-sans-serif, system-ui, sans-serif;
  letter-spacing: -0.004em;
  min-height: 100dvh;
  padding: 80px 16px 24px;
  -webkit-font-smoothing: antialiased;
}
main {
  background: #fff;
  border-radius: 18px;
  box-shadow: 0 0 0 1px rgb(28 60 122 / 0.08), 0 1px 2px rgb(28 60 122 / 0.05), 0 12px 32px -16px rgb(28 60 122 / 0.2);
  max-width: 424px;
  overflow-wrap: anywhere;
  padding: 26px 22px 28px;
  width: 100%;
}
.logo { background: var(--accent); border-radius: 28%; display: block; fill: #fff; height: 52px; padding: 8px; width: 52px; }
h1 { font-size: 24px; font-weight: 600; letter-spacing: -0.04em; line-height: 29px; margin-top: 20px; text-wrap: pretty; }
h1 + p { color: var(--fg-muted); font-size: 15px; line-height: 22px; margin-top: 6px; text-wrap: pretty; }
button {
  background: var(--accent);
  border: 0;
  border-radius: 11px;
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.25), 0 1px 2px rgb(11 44 122 / 0.3);
  color: #fff;
  cursor: pointer;
  font: 500 15px/20px Geist, ui-sans-serif, system-ui, sans-serif;
  height: 44px;
  letter-spacing: inherit;
  margin-top: 24px;
  width: 100%;
}
button:hover { background: var(--accent-hover); }
button.quiet { background: #fff; box-shadow: 0 0 0 1px rgb(28 60 122 / 0.13), 0 1px 2px rgb(28 60 122 / 0.08); color: var(--fg); }
button.quiet:hover { background: #f8fafe; }
button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
@media (min-width: 640px) {
  body { justify-content: center; padding: 80px 24px; }
  main {
    border-radius: 20px;
    box-shadow: 0 0 0 1px rgb(28 60 122 / 0.1), 0 24px 64px -20px rgb(28 60 122 / 0.38);
    padding: 30px 32px 32px;
  }
}
`;

function renderPage({ action, heading, text }: PageCopy): string {
  const form = action === undefined ? "" : `<form method="post">${pageButtons[action]}</form>`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${heading} · Huglead</title>
<style>${PAGE_STYLE}</style>
</head>
<body>
<main>
${PAGE_LOGO}
<h1>${heading}</h1>
<p>${text}</p>
${form}
</main>
<link rel="stylesheet" href="${PAGE_FONT}">
</body>
</html>
`;
}

const confirmPage = renderPage({
  action: "turnOff",
  heading: "Turn off the daily email?",
  text: "You'll stop getting the short email about new leads. They keep arriving in your assistant.",
});

const turnedOffPage = renderPage({
  action: "turnOn",
  heading: "The daily email is off",
  text: "New leads keep arriving in your assistant.",
});

const turnedOnPage = renderPage({
  heading: "The daily email is on",
  text: "You'll get it on days with new leads.",
});

const badLinkPage = renderPage({
  heading: "This link doesn't work",
  text: "Open the link in your newest Huglead email.",
});

export function registerEmailUnsubscribeRoutes(app: OpenAPIHono<AppEnv>): void {
  app.get(UNSUBSCRIBE_PATH, ipLimiter(time.ONE_MINUTE, 60), async (c) => {
    const userId = c.req.param("userId");

    if (!isDigestUnsubscribeToken(userId, c.req.query("token"))) {
      return c.html(badLinkPage, httpStatus.UNAUTHORIZED, PAGE_HEADERS);
    }

    const page = (await isDigestOff(userId)) ? turnedOffPage : confirmPage;

    return c.html(page, httpStatus.OK, PAGE_HEADERS);
  });

  app.post(UNSUBSCRIBE_PATH, ipLimiter(time.ONE_MINUTE, 60), async (c) => {
    const userId = c.req.param("userId");

    if (!isDigestUnsubscribeToken(userId, c.req.query("token"))) {
      return c.html(badLinkPage, httpStatus.UNAUTHORIZED, PAGE_HEADERS);
    }

    if ((await c.req.text()) === TURN_ON_BODY) {
      await turnDigestOn(userId);
      return c.html(turnedOnPage, httpStatus.OK, PAGE_HEADERS);
    }

    await turnDigestOff(userId);

    return c.html(turnedOffPage, httpStatus.OK, PAGE_HEADERS);
  });
}
