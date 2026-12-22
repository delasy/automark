import { forwardToPosthog } from "@automark/shared/utils";
import openNextWorker from "./.open-next/worker.js";
import { withRscCacheControl } from "./src/lib/rsc-cache-control.ts";

export { DOQueueHandler } from "./.open-next/worker.js";

export default {
  async fetch(request, env, ctx) {
    return (
      (await forwardToPosthog(request, env.NEXT_PUBLIC_POSTHOG_KEY)) ??
      withRscCacheControl(request, await openNextWorker.fetch(request, env, ctx))
    );
  },
};
