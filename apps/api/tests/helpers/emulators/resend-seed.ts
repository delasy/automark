import { createEmulator } from "emulate";
import { loopbackOrigin, type SeededEmulator } from "./common.js";
import type { ResendEmulatorContext } from "./context.js";

const RECIPIENT = "member@automark-emulated.test";

export async function startResendEmulator(): Promise<SeededEmulator<ResendEmulatorContext>> {
  const allowlist = [RECIPIENT];
  const emulator = await createEmulator({
    service: "resend",
    port: 0,
    hostname: "127.0.0.1",
    seed: { resend: { allowlist } },
  });

  return {
    emulator,
    context: { url: loopbackOrigin(emulator.url), recipient: RECIPIENT, allowlist },
  };
}
