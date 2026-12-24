import type { ChangelogItem } from "@huglead/shared/changelog";
import { formatDatetime } from "@huglead/shared/utils";
import { Chip, cn, Heading, Link, Text } from "@huglead/ui";
import Image from "next/image";
import type { ComponentPropsWithoutRef } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import rehypeSanitize from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import remarkBareUrlQuotes from "../../lib/remark-bare-url-quotes";
import { marketingMarkdownClassName } from "../marketing/marketing-prose.constant";
import { marketingSurfaceClassName } from "../marketing/marketing-surface.constant";
import {
  marketingHeadingClassName,
  marketingTitleLinkClassName,
} from "../marketing/marketing-type.constant";
import { MarketingProseAnchor } from "../marketing/MarketingProseAnchor";
import { MarketingProseTable } from "../marketing/MarketingProseTable";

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
    <article className={cn(marketingSurfaceClassName, "p-5 md:px-8 md:pt-7 md:pb-8")} id={item.id}>
      <Heading className={cn(marketingHeadingClassName(24), "text-balance")} level={3}>
        <Link className={marketingTitleLinkClassName} href={`#${item.id}`}>
          {item.title}
        </Link>
      </Heading>

      <div className="mt-1.5 flex items-center gap-2.5">
        <Chip color="accent">{`v${item.version}`}</Chip>
        <Text as="span" className="text-fg-muted">
          <time dateTime={item.date}>{formatDatetime(item.date, "long")}</time>
        </Text>
      </div>

      <div
        className={cn(
          marketingMarkdownClassName,
          "mt-4.5 [&_h2]:mt-6 [&_h2]:mb-2 [&_h2]:text-lg/6 [&_h2]:font-semibold [&_h2]:text-fg",
          "[&_li]:my-2.5",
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
