import { nodeTestConfig } from "@huglead/vitest-config";

export default nodeTestConfig({
  coverageInclude: ["src/index.ts", "src/blocks.ts"],
  jsExtensionAlias: true,
});
