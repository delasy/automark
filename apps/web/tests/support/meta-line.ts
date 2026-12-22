import { escapeRegExp } from "./regexp";

export type MetaLineItem = RegExp | string;

function itemSource(item: MetaLineItem): string {
  return typeof item === "string" ? escapeRegExp(item) : `(?:${item.source})`;
}

export function metaLinePattern(items: readonly MetaLineItem[]): RegExp {
  return new RegExp(`^${items.map(itemSource).join("\\s*·\\s*")}$`, "u");
}
