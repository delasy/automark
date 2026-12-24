import { routes } from "@huglead/shared/constants";
import * as z from "zod";
import { clientEnv } from "../env/client";

const AUTHORIZE_PATH = "/api/auth/oauth2/authorize";
const THIS_COMPUTER = "an app on this computer";

const signatureParams: ReadonlySet<string> = new Set(["ba_iat", "ba_param", "ba_pl", "exp", "sig"]);
const signInPrompts: ReadonlySet<string> = new Set(["create", "login"]);
const webProtocols: ReadonlySet<string> = new Set(["http:", "https:"]);

const LoopbackIpv4Schema = z.ipv4().startsWith("127.");

export interface ConsentRequest {
  clientId: string;
  restartPath: string;
  returnsTo: string;
}

function withoutSignature(query: URLSearchParams): URLSearchParams {
  return new URLSearchParams([...query].filter(([name]) => !signatureParams.has(name)));
}

function withoutSignInPrompts(prompt: string): string {
  return prompt
    .split(/\s+/u)
    .filter((value) => !signInPrompts.has(value))
    .join(" ");
}

export function isWebAddress(address: string): boolean {
  return webProtocols.has(new URL(address).protocol);
}

function returnDestination(redirectUri: string): string {
  const { host, hostname, protocol } = new URL(redirectUri);

  // Some app links open any website, as googlechromes://<host> does, so the host is shown here too.
  if (!isWebAddress(redirectUri)) {
    return `${THIS_COMPUTER} (${protocol}//${host})`;
  }

  const isLoopback =
    hostname === "localhost" ||
    hostname === "[::1]" ||
    LoopbackIpv4Schema.safeParse(hostname).success;

  return isLoopback ? THIS_COMPUTER : host;
}

export function readConsentRequest(query: URLSearchParams): ConsentRequest | null {
  const clientId = query.get("client_id") ?? "";
  const redirectUri = query.get("redirect_uri") ?? "";

  if (clientId === "" || !query.has("sig") || !URL.canParse(redirectUri)) {
    return null;
  }

  return {
    clientId,
    restartPath: `${routes.oauthSignIn}?${withoutSignature(query).toString()}`,
    returnsTo: returnDestination(redirectUri),
  };
}

// The person has just signed in, so asking for a fresh sign-in again would loop for ever.
export function authorizeUrl(query: URLSearchParams): string | null {
  if ((query.get("client_id") ?? "") === "") {
    return null;
  }

  const request = new URLSearchParams();

  for (const [name, value] of withoutSignature(query)) {
    const kept = name === "prompt" ? withoutSignInPrompts(value) : value;

    if (name !== "max_age" && (name !== "prompt" || kept !== "")) {
      request.append(name, kept);
    }
  }

  return `${clientEnv.NEXT_PUBLIC_API_URL}${AUTHORIZE_PATH}?${request.toString()}`;
}
