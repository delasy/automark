import type { Root } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkStringify from "remark-stringify";
import { unified } from "unified";
import { describe, expect, it } from "vitest";
import remarkBareUrlQuotes from "../../src/lib/remark-bare-url-quotes";

async function render(markdown: string): Promise<string> {
  const file = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkBareUrlQuotes)
    .use(remarkStringify)
    .process(markdown);
  return String(file);
}

async function transform(tree: Root): Promise<Root> {
  await unified().use(remarkBareUrlQuotes).run(tree);
  return tree;
}

describe("remarkBareUrlQuotes", () => {
  it("ends a bare URL at the quote that closes a JSON string", async () => {
    const tree = unified().use(remarkParse).use(remarkGfm).parse('{"url":"https://a.dev/x","n":1}');
    const result = await transform(tree);

    expect(result.children[0]).toMatchObject({
      children: [
        { type: "text", value: '{"url":"' },
        {
          children: [{ type: "text", value: "https://a.dev/x" }],
          type: "link",
          url: "https://a.dev/x",
        },
        { type: "text", value: '","n":1}' },
      ],
    });
  });

  it("trims JSON punctuation before the quote from a www link", async () => {
    const tree = unified().use(remarkParse).use(remarkGfm).parse('["www.a.dev/x],"]');
    const result = await transform(tree);

    expect(result.children[0]).toMatchObject({
      children: [
        { type: "text", value: '["' },
        {
          children: [{ type: "text", value: "www.a.dev/x" }],
          type: "link",
          url: "http://www.a.dev/x",
        },
        { type: "text", value: '],"]' },
      ],
    });
  });

  it("leaves bare URLs without quotes and written links alone", async () => {
    expect(await render("See https://a.dev/x today.\n")).toBe("See <https://a.dev/x> today.\n");
    expect(await render('[a "b"](https://a.dev/x)\n')).toBe('[a "b"](https://a.dev/x)\n');
  });

  it("turns a link whose text before the quote is no URL back into text", async () => {
    const tree: Root = {
      children: [
        {
          children: [
            { children: [{ type: "text", value: '"x' }], type: "link", url: '"x' },
            { children: [{ type: "text", value: '//"' }], type: "link", url: '//"' },
          ],
          type: "paragraph",
        },
      ],
      type: "root",
    };

    expect(await transform(tree)).toEqual({
      children: [
        {
          children: [
            { type: "text", value: '"x' },
            { type: "text", value: '//"' },
          ],
          type: "paragraph",
        },
      ],
      type: "root",
    });
  });

  it("ignores links with several children and links whose text is not their URL", async () => {
    const tree: Root = {
      children: [
        {
          children: [
            {
              children: [
                { type: "text", value: 'a"' },
                { type: "text", value: "b" },
              ],
              type: "link",
              url: "https://a.dev",
            },
            { children: [{ type: "text", value: 'b"' }], type: "link", url: "https://b.dev" },
            { children: [], type: "link", url: "https://c.dev" },
          ],
          type: "paragraph",
        },
      ],
      type: "root",
    };

    expect(await transform(structuredClone(tree))).toEqual(tree);
  });
});
