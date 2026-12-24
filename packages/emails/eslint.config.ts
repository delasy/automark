import config from "@huglead/eslint-config/react";
import { defineConfig } from "eslint/config";

export default defineConfig({ ignores: ["src/generated/**"] }, ...config);
