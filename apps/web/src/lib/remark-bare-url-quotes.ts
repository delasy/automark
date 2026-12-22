import type { Link, Root, Text } from "mdast";
import { SKIP, visit } from "unist-util-visit";

const BARE_URL_PREFIXES = ["", "http://"] as const;
const TRAILING_JSON_PUNCTUATION = /[,\]}]+$/u;
const QUOTE = '"';

function bareUrlPrefix(link: Link, text: Text): string | null {
  const linkStart = link.position?.start.offset;
  const textStart = text.position?.start.offset;

  if (linkStart !== undefined && textStart !== undefined && linkStart !== textStart) {
    return null;
  }

  return BARE_URL_PREFIXES.find((prefix) => link.url === `${prefix}${text.value}`) ?? null;
}

function onlyText(link: Link): Text | null {
  const [child] = link.children;
  return link.children.length === 1 && child?.type === "text" ? child : null;
}

export default function remarkBareUrlQuotes() {
  return (tree: Root) => {
    visit(tree, "link", (link, index, parent) => {
      const text = onlyText(link);

      if (parent === undefined || index === undefined || text === null) {
        return undefined;
      }

      const quoteAt = text.value.indexOf(QUOTE);
      const prefix = quoteAt === -1 ? null : bareUrlPrefix(link, text);

      if (prefix === null) {
        return undefined;
      }

      const head = text.value.slice(0, quoteAt).replace(TRAILING_JSON_PUNCTUATION, "");
      const rest: Text = { type: "text", value: text.value.slice(head.length) };

      if (head === "" || !URL.canParse(`${prefix}${head}`)) {
        parent.children.splice(index, 1, { type: "text", value: text.value });
        return [SKIP, index + 1];
      }

      const trimmed: Link = {
        ...link,
        children: [{ type: "text", value: head }],
        url: `${prefix}${head}`,
      };
      parent.children.splice(index, 1, trimmed, rest);
      return [SKIP, index + 2];
    });
  };
}
