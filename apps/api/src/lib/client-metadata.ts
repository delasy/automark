import { ABORTED, untilAborted } from "@huglead/async-utils";
import { assertPublicUrlWithDns } from "./web/ssrf.js";

export async function fetchClientMetadataResource(
  input: Request | string | URL,
  init?: RequestInit,
): Promise<Response> {
  const request = new Request(input, { ...init, redirect: "manual" });
  const target = await untilAborted(assertPublicUrlWithDns(request.url), request.signal);

  if (target === ABORTED) {
    throw request.signal.reason;
  }

  if (!target.ok) {
    throw new Error(`client metadata address refused: ${target.reason}`);
  }

  return fetch(request);
}
