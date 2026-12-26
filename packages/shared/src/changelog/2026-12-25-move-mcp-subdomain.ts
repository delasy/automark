import type { ChangelogItem } from "./index.js";

export const moveMcpSubdomainEntry: ChangelogItem = {
  id: "move-mcp-subdomain",
  title: "A new URL for your assistant",
  description:
    "Connect your assistant at mcp.huglead.com/mcp, and replace any connection that uses the old URL.",
  version: "0.1.8",
  date: "2026-12-25",
  body: `Your assistant now connects to Huglead at \`https://mcp.huglead.com/mcp\`, and you can copy that URL from the [connect page](/connect).

- Connections made with the old URL no longer work, so remove Huglead from each assistant you use.
- Add Huglead again with the new URL, following the steps for your assistant on the connect page.
- Sign in with the same Huglead account when your assistant asks.
- Your leads, settings and subscription stay as they are.

Everyone in your organization who connected an assistant has to do this once.`,
};
