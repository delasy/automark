import type { Page, Request } from "@playwright/test";

export function recordMainFrameUrls(page: Page): string[] {
  const visited: string[] = [];

  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) {
      visited.push(frame.url());
    }
  });

  return visited;
}

export function recordRequests(page: Page, matches: (request: Request) => boolean): Request[] {
  const recorded: Request[] = [];

  page.on("request", (request) => {
    if (matches(request)) {
      recorded.push(request);
    }
  });

  return recorded;
}

export function isOrganizationSeenRequest(request: Request, organizationId: string): boolean {
  return (
    request.method() === "POST" &&
    new URL(request.url()).pathname === `/api/organizations/${organizationId}/seen`
  );
}
