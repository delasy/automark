import config from "@automark/eslint-config/next";
import { defineConfig } from "eslint/config";

export default defineConfig(config, {
  files: ["tests/**/*.ts"],
  rules: {
    "no-empty-pattern": ["error", { allowObjectPatternsAsParameters: true }],
  },
});
