import { nodeTestConfig } from "@automark/vitest-config";
import { mergeConfig } from "vitest/config";

export default mergeConfig(nodeTestConfig({ jsExtensionAlias: true }), {
  test: { globalSetup: ["./tests/global-setup.ts"] },
});
