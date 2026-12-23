import { nodeTestConfig } from "@huglead/vitest-config";
import { mergeConfig } from "vitest/config";

export default mergeConfig(nodeTestConfig({ coverageInclude: ["src/lib/**/*.{ts,tsx}"] }), {
  oxc: { jsx: { runtime: "automatic" } },
});
