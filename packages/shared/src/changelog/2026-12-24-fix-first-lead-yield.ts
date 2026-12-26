import type { ChangelogItem } from "./index.js";

export const fixFirstLeadYieldEntry: ChangelogItem = {
  id: "fix-first-lead-yield",
  title: "First searches look back a month",
  description:
    "Add a product and its first searches look back a month for people asking for one like it.",
  version: "0.1.3",
  date: "2026-12-24",
  body: `A new product's first searches look back a month for people asking for one like it, then try other phrases while few leads are found.`,
};
