import { nodeTestConfig } from "@automark/vitest-config";

export default nodeTestConfig({ coverageInclude: ["src/lib/**/*.ts"], jsExtensionAlias: true });
