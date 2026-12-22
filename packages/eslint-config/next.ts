import { defineConfig } from "eslint/config";
import reactConfig from "./react.js";

export default defineConfig(reactConfig, {
  ignores: ["next-env.d.ts"],
});
