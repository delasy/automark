import { authQueryParams, httpStatus, routes } from "@huglead/shared/constants";
import { postSignInPath, withReturnPath } from "@huglead/shared/utils";
import { isPossibleOrganizationSlug } from "@huglead/shared/validators";
import { getSessionCookie } from "better-auth/cookies";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { hasPathPrefix } from "./lib/path-prefix";

const NOT_FOUND_PATH = "/404/not-found";
const SIGNED_IN_CONNECT_PATH = `${routes.connect}/signed-in`;
const REDIRECT_CACHE_CONTROL = "private, no-store";

const guestPaths: ReadonlySet<string> = new Set([
  routes.forgotPassword,
  routes.login,
  routes.loginLinkSent,
  routes.resetPassword,
  routes.signup,
]);

const publicPaths: ReadonlySet<string> = new Set([
  routes.accountApproveEmail,
  routes.changelog,
  routes.connect,
  routes.home,
  routes.oauthError,
  routes.pricing,
  routes.privacy,
  routes.refunds,
  routes.terms,
]);

const publicPrefixes: ReadonlyArray<string> = ["/invite"];

const authenticatedPrefixes: ReadonlyArray<string> = [
  routes.account,
  routes.dashboard,
  "/oauth",
  routes.onboarding,
];

function isPublicPath(pathname: string): boolean {
  return publicPaths.has(pathname) || hasPathPrefix(pathname, publicPrefixes);
}

function rewrite(request: NextRequest, path: string): NextResponse {
  return NextResponse.rewrite(new URL(path, request.url));
}

function notFound(request: NextRequest): NextResponse {
  return rewrite(request, NOT_FOUND_PATH);
}

function redirect(request: NextRequest, path: string): NextResponse {
  const response = NextResponse.redirect(new URL(path, request.url), httpStatus.TEMPORARY_REDIRECT);
  response.headers.set("Cache-Control", REDIRECT_CACHE_CONTROL);
  return response;
}

function signInThenReturn(request: NextRequest, target: string): NextResponse {
  return redirect(request, withReturnPath(routes.login, target));
}

function signedInLanding(request: NextRequest): NextResponse {
  return redirect(
    request,
    postSignInPath(request.nextUrl.searchParams.get(authQueryParams.RETURN_PATH)),
  );
}

export function proxy(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;
  const hasSession = getSessionCookie(request) !== null;

  if (guestPaths.has(pathname)) {
    return hasSession ? signedInLanding(request) : NextResponse.next();
  }

  if (pathname === routes.connect && hasSession) {
    return rewrite(request, SIGNED_IN_CONNECT_PATH);
  }

  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  if (hasPathPrefix(pathname, authenticatedPrefixes)) {
    return hasSession
      ? NextResponse.next()
      : signInThenReturn(request, `${pathname}${request.nextUrl.search}`);
  }

  const [, organizationSlug = ""] = pathname.split("/");
  return hasSession && isPossibleOrganizationSlug(organizationSlug)
    ? NextResponse.next()
    : notFound(request);
}

export const config = {
  matcher: [
    {
      source:
        "/((?!api/|_next/|rx(?:/|$)|.*\\.(?:css|ico|jpeg|jpg|js|json|map|md|png|svg|txt|webmanifest|webp|xml)$).*)",
      missing: [{ type: "header", key: "next-router-prefetch" }],
    },
    {
      source:
        "/((?:account|connect|dashboard|forgot-password|login|login-link-sent|onboarding|reset-password|signup)(?:/.*)?)",
      has: [{ type: "header", key: "next-router-prefetch" }],
    },
  ],
};
