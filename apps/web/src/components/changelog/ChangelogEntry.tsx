import type { ChangelogItem } from "@automark/shared/changelog";
import { formatDatetime } from "@automark/shared/utils";
import { cn, Heading } from "@automark/ui";
import Image from "next/image";
import type { ComponentPropsWithoutRef } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import rehypeSanitize from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import remarkBareUrlQuotes from "../../lib/remark-bare-url-quotes";
import { marketingMarkdownClassName } from "../marketing/marketing-prose.constant";
import {
  marketingHeadingClassName,
  marketingMetaClassName,
  marketingTitleLinkClassName,
} from "../marketing/marketing-type.constant";
import { MarketingProseAnchor } from "../marketing/MarketingProseAnchor";
import { MarketingProseTable } from "../marketing/MarketingProseTable";
import { MetaLine } from "../MetaLine";

interface ChangelogEntryProps {
  item: ChangelogItem;
}

const remarkPlugins = [remarkGfm, remarkBareUrlQuotes];
const rehypePlugins = [rehypeSanitize];

interface ImageProps extends ComponentPropsWithoutRef<"img"> {
  node?: unknown;
}

const IMAGE_CLASS = cn(
  "my-4 h-auto max-w-full rounded-lg outline -outline-offset-1 outline-border",
);
const imageSizeFragmentRegex = /#(\d{2,4})x(\d{2,4})$/;

function ChangelogImage({ alt, node: _node, src, ...props }: Readonly<ImageProps>) {
  const match = typeof src === "string" ? imageSizeFragmentRegex.exec(src) : null;

  if (typeof src === "string" && match?.[1] !== undefined && match[2] !== undefined) {
    return (
      <Image
        alt={alt ?? ""}
        className={IMAGE_CLASS}
        height={Number(match[2])}
        quality={75}
        src={src}
        width={Number(match[1])}
      />
    );
  }

  return <img alt={alt ?? ""} className={IMAGE_CLASS} loading="lazy" src={src} {...props} />;
}

const components: Components = {
  a: MarketingProseAnchor,
  img: ChangelogImage,
  table: MarketingProseTable,
};

export function ChangelogEntry({ item }: Readonly<ChangelogEntryProps>) {
  return (
    <article
      className="border-b border-border py-8 last:border-b-0 last:pb-0 first-of-type:pt-0"
      id={item.id}
    >
      <Heading className={cn(marketingHeadingClassName(20), "text-balance")} level={3}>
        <a className={marketingTitleLinkClassName} href={`#${item.id}`}>
          {item.title}
        </a>
      </Heading>

      <MetaLine
        className={cn(marketingMetaClassName, "mt-1.5")}
        items={[
          { content: `v${item.version}`, key: "version" },
          {
            content: <time dateTime={item.date}>{formatDatetime(item.date)}</time>,
            key: "date",
          },
        ]}
      />

      <div
        className={cn(
          marketingMarkdownClassName,
          "mt-4 [&_h2]:mt-6 [&_h2]:text-heading-20 [&_h2]:tracking-display",
          "[&_h3]:mt-4 [&_h3]:text-base/6",
        )}
      >
        <ReactMarkdown
          components={components}
          rehypePlugins={rehypePlugins}
          remarkPlugins={remarkPlugins}
        >
          {item.body}
        </ReactMarkdown>
      </div>
    </article>
  );
}
