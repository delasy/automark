import { inject } from "vitest";
import { vitestPoolId } from "../../env.js";

export const EMULATED_GOOGLE_CLIENT_ID = "automark-emulated-google-client";
export const EMULATED_GOOGLE_CLIENT_SECRET = "automark-emulated-google-secret";

export interface GoogleSeededUser {
  email: string;
  name: string;
}

export interface GoogleEmulatorContext {
  url: string;
  signInUser: GoogleSeededUser;
  unknownUser: GoogleSeededUser;
}

export interface ResendEmulatorContext {
  url: string;
  recipient: string;
  allowlist: string[];
}

export interface AwsEmulatorContext {
  url: string;
  publicBucket: string;
}

export interface EmulatorContext {
  google: GoogleEmulatorContext;
  resend: ResendEmulatorContext;
  aws: AwsEmulatorContext;
}

declare module "vitest" {
  export interface ProvidedContext {
    emulators: EmulatorContext[];
  }
}

export function emulators(): EmulatorContext {
  const sets = inject("emulators");
  const poolId = vitestPoolId();
  const set = sets[poolId - 1];

  if (set === undefined) {
    throw new Error(
      `No emulator set for vitest pool ${String(poolId)}; the global setup started ${String(sets.length)}`,
    );
  }

  return set;
}
