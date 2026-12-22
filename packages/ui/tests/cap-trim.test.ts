import fc from "fast-check";
import { createElement, isValidElement, type ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { trimToCap } from "../src/components/cap-trim.js";

interface MarkProps {
  index: number;
}

interface ElementMarker {
  element: true;
}

type Child = string | number | null | false | ElementMarker;

interface TextItem {
  kind: "text";
  text: string;
}

interface ElementItem {
  index: number;
  kind: "element";
}

type Item = TextItem | ElementItem;

interface ItemProps {
  children?: unknown;
  index?: number;
}

function Mark(_props: Readonly<MarkProps>): null {
  return null;
}

const child: fc.Arbitrary<Child> = fc.oneof(
  fc.constantFrom("Save", "Delete ", " ", "  ", "", "3 files"),
  fc.string(),
  fc.integer({ min: 0, max: 999 }),
  fc.constantFrom(null, false),
  fc.constant<ElementMarker>({ element: true }),
);

function toNode(value: Child, index: number): ReactNode {
  return typeof value === "object" && value !== null ? createElement(Mark, { index }) : value;
}

function expectedItems(children: Child[]): Item[] {
  const items: Item[] = [];

  children.forEach((value, index) => {
    if (typeof value === "string" || typeof value === "number") {
      const last = items.at(-1);

      if (last?.kind === "text") {
        last.text += String(value);
      } else {
        items.push({ kind: "text", text: String(value) });
      }
    } else if (value !== null && value !== false) {
      items.push({ index, kind: "element" });
    }
  });

  return items.filter((item) => item.kind === "element" || item.text.trim() !== "");
}

function actualItems(nodes: ReactNode[]): Item[] {
  return nodes.map((node): Item => {
    if (!isValidElement<ItemProps>(node)) {
      throw new Error("trimToCap returned a node that is not an element");
    }

    return node.type === Mark
      ? { index: node.props.index ?? -1, kind: "element" }
      : { kind: "text", text: String(node.props.children) };
  });
}

describe("trimToCap", () => {
  it("lays each non-blank text run out as one item, with every element in place", () => {
    fc.assert(
      fc.property(fc.array(child, { maxLength: 8 }), (children) => {
        const nodes = trimToCap(children.map(toNode));
        const keys = nodes.map((node) => (isValidElement(node) ? node.key : null));

        expect(actualItems(nodes)).toEqual(expectedItems(children));
        expect(new Set(keys).size).toBe(keys.length);
      }),
    );
  });
});
