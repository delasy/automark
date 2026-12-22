import { authQueryParams, routes } from "../constants/route.constant.js";

const RETURN_PATH_MAX_LENGTH = 2048;

const PROBE_ORIGIN = "https://return-path.invalid";
const CONTROL_CHARACTER = /\p{Cc}/u;

export function safeReturnPath(value: string | null | undefined): string | null {
  if (
    value === null ||
    value === undefined ||
    value.length > RETURN_PATH_MAX_LENGTH ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\") ||
    CONTROL_CHARACTER.test(value) ||
    !URL.canParse(value, PROBE_ORIGIN)
  ) {
    return null;
  }

  const url = new URL(value, PROBE_ORIGIN);
  const path = `${url.pathname}${url.search}${url.hash}`;

  return url.origin === PROBE_ORIGIN && !path.startsWith("//") ? path : null;
}

export function postSignInPath(returnPath: string | null | undefined): string {
  return safeReturnPath(returnPath) ?? routes.dashboard;
}

export function withReturnPath(path: string, returnPath: string | null | undefined): string {
  const safe = safeReturnPath(returnPath);

  if (safe === null) {
    return path;
  }

  const query = new URLSearchParams({ [authQueryParams.RETURN_PATH]: safe }).toString();
  return `${path}${path.includes("?") ? "&" : "?"}${query}`;
}
