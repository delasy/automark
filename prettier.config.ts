import type { Config } from "prettier";

const config: Config = {
  semi: true,
  singleQuote: false,
  trailingComma: "all",
  printWidth: 100,
  tabWidth: 2,
  plugins: [
    "prettier-plugin-organize-imports",
    "prettier-plugin-prisma",
    "prettier-plugin-tailwindcss",
  ],
  tailwindFunctions: ["cn"],
  tailwindStylesheet: "./apps/web/src/app/globals.css",
};

export default config;
