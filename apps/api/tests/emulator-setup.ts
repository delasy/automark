import { beforeEach, expect } from "vitest";
import { resetRateLimitFakes } from "./helpers/cloudflare-workers.js";
import {
  EMULATED_GOOGLE_CLIENT_ID,
  EMULATED_GOOGLE_CLIENT_SECRET,
  emulators,
} from "./helpers/emulators/context.js";
import { installEmulatorFetch } from "./helpers/emulators/fetch.js";

const EMULATOR_SUITE_DIR = "/tests/integration/emulators/";

if ((expect.getState().testPath ?? "").includes(EMULATOR_SUITE_DIR)) {
  const { google, resend, aws } = emulators();

  process.env.E2E = "false";
  process.env.GOOGLE_OAUTH_CLIENT_ID = EMULATED_GOOGLE_CLIENT_ID;
  process.env.GOOGLE_OAUTH_CLIENT_SECRET = EMULATED_GOOGLE_CLIENT_SECRET;
  process.env.R2_ENDPOINT = aws.url;
  process.env.R2_FORCE_PATH_STYLE = "true";
  installEmulatorFetch({ google: google.url, resend: resend.url });
  beforeEach(resetRateLimitFakes);
}
