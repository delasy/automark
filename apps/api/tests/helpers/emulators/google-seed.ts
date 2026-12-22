import { createEmulator, type SeedConfig } from "emulate";
import { loopbackOrigin, type SeededEmulator } from "./common.js";
import type { GoogleEmulatorContext, GoogleSeededUser } from "./context.js";

const GOOGLE_SIGN_IN_CALLBACK_PATH = "/api/auth/callback/google";

const SIGN_IN_USER: GoogleSeededUser = {
  email: "ada@automark-emulated.test",
  name: "Ada Emulated",
};
const UNKNOWN_USER: GoogleSeededUser = {
  email: "stranger@automark-emulated.test",
  name: "Stranger Emulated",
};

export interface GoogleSeedInput {
  apiBaseUrl: string;
  clientId: string;
  clientSecret: string;
}

function googleSeed(input: GoogleSeedInput): SeedConfig {
  return {
    google: {
      strict_scopes: true,
      users: [SIGN_IN_USER, UNKNOWN_USER],
      oauth_clients: [
        {
          client_id: input.clientId,
          client_secret: input.clientSecret,
          name: "Automark",
          redirect_uris: [new URL(GOOGLE_SIGN_IN_CALLBACK_PATH, input.apiBaseUrl).toString()],
        },
      ],
    },
  };
}

export async function startGoogleEmulator(
  input: GoogleSeedInput,
): Promise<SeededEmulator<GoogleEmulatorContext>> {
  const emulator = await createEmulator({
    service: "google",
    port: 0,
    hostname: "127.0.0.1",
    seed: googleSeed(input),
  });

  return {
    emulator,
    context: {
      url: loopbackOrigin(emulator.url),
      signInUser: SIGN_IN_USER,
      unknownUser: UNKNOWN_USER,
    },
  };
}
