import { createEmulator } from "emulate";
import { loopbackOrigin, type SeededEmulator } from "./common.js";
import type { AwsEmulatorContext } from "./context.js";

export interface AwsSeedInput {
  publicBucket: string;
}

export async function startAwsEmulator(
  input: AwsSeedInput,
): Promise<SeededEmulator<AwsEmulatorContext>> {
  const emulator = await createEmulator({
    service: "aws",
    port: 0,
    hostname: "127.0.0.1",
    seed: { aws: { s3: { buckets: [{ name: input.publicBucket }] } } },
  });

  return {
    emulator,
    context: { url: loopbackOrigin(emulator.url), ...input },
  };
}
