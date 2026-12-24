import type { OpenAPIHono } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import { isDigestUnsubscribeToken, turnDigestOff } from "../engine/digest-opt-out.js";
import type { AppEnv } from "../lib/factory.js";
import { ipLimiter } from "../middlewares/limiter.middleware.js";

interface PageCopy {
  button?: string;
  heading: string;
  text: string;
}

const UNSUBSCRIBE_PATH = "/api/email/unsubscribe/:userId";
const PAGE_HEADERS = { "Cache-Control": "no-store" };

const PAGE_STYLE = `
:root {
  color-scheme: light dark;
  --bg: #ffffff;
  --fg: #000000;
  --fg-muted: #666666;
  --accent: #19a337;
  --cta: #13812b;
  --cta-hover: #106f25;
  --cta-fg: #ffffff;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #000000;
    --fg: #fafafa;
    --fg-muted: #9b9b9b;
    --cta: #19a337;
    --cta-hover: #3fb356;
    --cta-fg: #000000;
  }
}
* { box-sizing: border-box; margin: 0; }
body {
  background: var(--bg);
  color: var(--fg);
  font-family: ui-sans-serif, system-ui, sans-serif;
  line-height: 1.5;
}
main { margin: 0 auto; max-width: 28rem; padding: clamp(3rem, 18vh, 10rem) 1.5rem 3rem; }
.brand { font-size: 1.125rem; font-weight: 700; letter-spacing: -0.03em; }
h1 { font-size: 1.5rem; letter-spacing: -0.02em; line-height: 2rem; margin-top: 2rem; }
h1 + p { color: var(--fg-muted); margin-top: 0.5rem; }
button {
  background: var(--cta);
  border: 0;
  border-radius: 0.375rem;
  color: var(--cta-fg);
  cursor: pointer;
  font: inherit;
  font-weight: 500;
  margin-top: 1.5rem;
  min-height: 2.75rem;
  padding: 0 1.25rem;
}
button:hover { background: var(--cta-hover); }
button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
`;

function renderPage({ button, heading, text }: PageCopy): string {
  const form =
    button === undefined
      ? ""
      : `<form method="post"><button type="submit">${button}</button></form>`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${heading}</title>
<style>${PAGE_STYLE}</style>
</head>
<body>
<main>
<p class="brand">huglead</p>
<h1>${heading}</h1>
<p>${text}</p>
${form}
</main>
</body>
</html>
`;
}

const confirmPage = renderPage({
  button: "Turn it off",
  heading: "Turn off the daily email?",
  text: "You'll stop getting the short email about new leads. They keep arriving in your assistant.",
});

const turnedOffPage = renderPage({
  heading: "The daily email is off",
  text: "New leads keep arriving in your assistant.",
});

const badLinkPage = renderPage({
  heading: "This link doesn't work",
  text: "Open the link in your newest Huglead email.",
});

export function registerEmailUnsubscribeRoutes(app: OpenAPIHono<AppEnv>): void {
  app.get(UNSUBSCRIBE_PATH, ipLimiter(time.ONE_MINUTE, 60), (c) =>
    isDigestUnsubscribeToken(c.req.param("userId"), c.req.query("token"))
      ? c.html(confirmPage, httpStatus.OK, PAGE_HEADERS)
      : c.html(badLinkPage, httpStatus.UNAUTHORIZED, PAGE_HEADERS),
  );

  app.post(UNSUBSCRIBE_PATH, ipLimiter(time.ONE_MINUTE, 60), async (c) => {
    const userId = c.req.param("userId");

    if (!isDigestUnsubscribeToken(userId, c.req.query("token"))) {
      return c.html(badLinkPage, httpStatus.UNAUTHORIZED, PAGE_HEADERS);
    }

    await turnDigestOff(userId);

    return c.html(turnedOffPage, httpStatus.OK, PAGE_HEADERS);
  });
}
