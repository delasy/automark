import { AUTO_GENERATED, type Stripper, unchanged } from "./edits.ts";

export const stripIgnore: Stripper = (_file, original) => {
  const out: string[] = [];
  const kept: string[] = [];
  let removed = 0;
  for (const line of original.split("\n")) {
    if (!/^\s*#/.test(line)) out.push(line);
    else if (AUTO_GENERATED.test(line.replace(/^\s*#+\s*/, ""))) {
      kept.push("auto-generated");
      out.push(line);
    } else removed++;
  }
  if (!removed) return unchanged(original, kept);
  const text = out
    .join("\n")
    .replace(/^\n+/, "")
    .replace(/\n{3,}/g, "\n\n");
  return { text, removed, kept };
};
