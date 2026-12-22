import { cn } from "@automark/ui";
import type { ReactNode } from "react";

export interface MetaItem {
  content: ReactNode;
  key: string;
}

export type MetaLineVariant = "list" | "meta" | "wrap";

interface MetaLineProps {
  className?: string;
  items: readonly MetaItem[];
  variant?: MetaLineVariant;
}

interface MetaLineVariantStyle {
  content: string | null;
  dot: string;
  item: string;
  itemTag: "li" | "span";
  items: string;
  itemsTag: "span" | "ul";
  root: string;
  rootTag: "div" | "span";
}

const variantStyles: Record<MetaLineVariant, MetaLineVariantStyle> = {
  list: {
    content: cn("min-w-0 wrap-break-word"),
    dot: cn("shrink-0 text-center"),
    item: cn("min-w-0"),
    itemTag: "li",
    items: cn("gap-x-1 gap-y-0.5"),
    itemsTag: "ul",
    root: cn("text-sm/5"),
    rootTag: "div",
  },
  meta: {
    content: null,
    dot: cn("text-left"),
    item: cn("shrink-0 items-center whitespace-nowrap"),
    itemTag: "span",
    items: cn("items-center gap-x-2 gap-y-1"),
    itemsTag: "span",
    root: cn("font-mono text-xs/4"),
    rootTag: "span",
  },
  wrap: {
    content: cn("min-w-0 wrap-break-word"),
    dot: cn("shrink-0 text-left"),
    item: cn("min-w-0"),
    itemTag: "span",
    items: cn("gap-x-2 gap-y-1"),
    itemsTag: "span",
    root: cn("font-mono text-xs/4"),
    rootTag: "span",
  },
};

export function MetaLine({ className, items, variant = "meta" }: Readonly<MetaLineProps>) {
  const styles = variantStyles[variant];
  const { itemTag: Item, itemsTag: Items, rootTag: Root } = styles;

  return (
    <Root className={cn("min-w-0 overflow-hidden text-fg-muted", styles.root, className)}>
      <Items className={cn("-ml-4 flex flex-wrap", styles.items)}>
        {items.map((item, index) => (
          <Item className={cn("flex", styles.item, index === 0 ? "ml-4" : null)} key={item.key}>
            {index === 0 ? null : (
              <span aria-hidden="true" className={cn("w-4 text-fg-subtle", styles.dot)}>
                ·
              </span>
            )}
            {styles.content === null ? (
              item.content
            ) : (
              <span className={styles.content}>{item.content}</span>
            )}
          </Item>
        ))}
      </Items>
    </Root>
  );
}
