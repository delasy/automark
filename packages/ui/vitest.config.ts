import { nodeTestConfig } from "@huglead/vitest-config";
import { mergeConfig } from "vitest/config";

export default mergeConfig(
  nodeTestConfig({
    coverageInclude: ["src/*.ts"],
    jsExtensionAlias: true,
  }),
  {
    test: { environment: "happy-dom" },
  },
);
