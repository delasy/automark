import { createClient, type RpcClient, type RpcFetch } from "@automark/rpc";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { clientEnv } from "../env/client";

const WORKERS_USER_AGENT = "Cloudflare-Workers";

interface ApiServiceBinding {
  fetch: RpcFetch;
}

declare global {
  interface CloudflareEnv {
    API?: ApiServiceBinding;
  }
}

function apiBindingFetch(): RpcFetch | undefined {
  if (navigator.userAgent !== WORKERS_USER_AGENT) {
    return undefined;
  }

  const binding = getCloudflareContext().env.API;

  return binding?.fetch.bind(binding);
}

export function createServerApiClient(cookie?: string | null): RpcClient {
  return createClient(clientEnv.NEXT_PUBLIC_API_URL, {
    cookie: cookie ?? null,
    fetch: apiBindingFetch(),
  });
}
