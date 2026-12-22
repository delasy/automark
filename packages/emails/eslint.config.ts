import config from "@automark/eslint-config/react";
import { defineConfig } from "eslint/config";

export default defineConfig({ ignores: ["src/generated/**"] }, ...config);
