import { urlOf } from "../fetch-routes.js";

export type EmulatedService = "google" | "resend";

export type EmulatorUrls = Readonly<Record<EmulatedService, string>>;

type FetchInput = Parameters<typeof fetch>[0];

interface InstalledEmulatorFetch {
  urls: EmulatorUrls;
  passthrough: typeof fetch;
}

interface EmulatedRoute {
  service: EmulatedService;
  pathname: string;
}

const EMULATED_HOSTS: ReadonlyMap<string, EmulatedService> = new Map([
  ["accounts.google.com", "google"],
  ["api.resend.com", "resend"],
]);

const GOOGLE_OAUTH_HOST = "oauth2.googleapis.com";
const GOOGLE_OAUTH_PATHS: ReadonlyMap<string, string> = new Map([
  ["/token", "/oauth2/token"],
  ["/revoke", "/oauth2/revoke"],
]);

let installed: InstalledEmulatorFetch | null = null;

function emulatedRoute(url: URL): EmulatedRoute | null {
  const service = EMULATED_HOSTS.get(url.hostname);

  if (service !== undefined) {
    return { service, pathname: url.pathname };
  }

  const pathname =
    url.hostname === GOOGLE_OAUTH_HOST ? GOOGLE_OAUTH_PATHS.get(url.pathname) : undefined;

  return pathname === undefined ? null : { service: "google", pathname };
}

async function retarget(input: FetchInput, target: URL): Promise<FetchInput> {
  if (!(input instanceof Request)) {
    return target;
  }

  const hasBody = input.method !== "GET" && input.method !== "HEAD";

  return new Request(target, {
    method: input.method,
    headers: input.headers,
    body: hasBody ? await input.arrayBuffer() : undefined,
    redirect: input.redirect,
    signal: input.signal,
  });
}

export async function emulatorFetch(input: FetchInput, init?: RequestInit): Promise<Response> {
  if (installed === null) {
    throw new Error("emulatorFetch runs only in files under tests/integration/emulators/");
  }

  const url = new URL(urlOf(input));
  const route = emulatedRoute(url);

  if (route !== null) {
    const target = new URL(installed.urls[route.service]);
    target.pathname = route.pathname;
    target.search = url.search;

    return installed.passthrough(await retarget(input, target), init);
  }

  return installed.passthrough(input, init);
}

export function installEmulatorFetch(urls: EmulatorUrls): void {
  if (installed !== null) {
    throw new Error("emulator fetch is already installed");
  }

  installed = { urls, passthrough: globalThis.fetch };
  globalThis.fetch = emulatorFetch;
}
