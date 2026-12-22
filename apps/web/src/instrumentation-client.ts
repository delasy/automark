import "./lib/zod-config";

import { posthogConfig } from "@automark/shared/constants";
import { clientEnv } from "./env/client";
import { analyticsSessionId } from "./lib/analytics";
import { installGlobalErrorHandlers, startErrorReporting } from "./lib/error-reporting";

startErrorReporting({
  browser: { captureUrl: `${posthogConfig.API_PATH}/i/v0/e`, sessionId: analyticsSessionId },
  environment: clientEnv.NEXT_PUBLIC_APP_ENV,
  key: clientEnv.NEXT_PUBLIC_POSTHOG_KEY,
  release: clientEnv.NEXT_PUBLIC_RELEASE,
});
installGlobalErrorHandlers(window);
