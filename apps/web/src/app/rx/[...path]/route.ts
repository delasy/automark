import { httpStatus } from "@automark/shared/constants";
import { forwardToPosthog } from "@automark/shared/utils";
import { clientEnv } from "../../../env/client";

export const runtime = "nodejs";

async function forward(request: Request): Promise<Response> {
  return (
    (await forwardToPosthog(request, clientEnv.NEXT_PUBLIC_POSTHOG_KEY)) ??
    new Response(null, { status: httpStatus.NOT_FOUND })
  );
}

export { forward as GET, forward as POST };
