import { nodeTestConfig } from "@automark/vitest-config";

export default nodeTestConfig({
  coverageExclude: [
    "src/constants/**",
    "src/dtos/**",
    "src/validators/**",
    "src/utils/index.ts",
    "src/**/*.d.ts",
  ],
  jsExtensionAlias: true,
});
