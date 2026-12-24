import { cn, Heading, Link, Text } from "@huglead/ui";
import type { ComponentPropsWithoutRef } from "react";
import ReactMarkdown, { type Components, type ExtraProps } from "react-markdown";
import rehypeSanitize from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import { type LegalHeading, legalHeadings } from "../../lib/legal-headings";
import remarkBareUrlQuotes from "../../lib/remark-bare-url-quotes";
import { siteLinkFocusClassName } from "../layouts/site-nav.constant";
import { JumpNav } from "../marketing/JumpNav";
import { marketingMarkdownClassName } from "../marketing/marketing-prose.constant";
import { marketingSurfaceClassName } from "../marketing/marketing-surface.constant";
import { marketingHeadingClassName } from "../marketing/marketing-type.constant";
import { MarketingProseAnchor } from "../marketing/MarketingProseAnchor";
import { MarketingProseTable } from "../marketing/MarketingProseTable";

type SectionHeadingProps = ComponentPropsWithoutRef<"h2"> & ExtraProps;

const CONTENTS_LABEL_ID = "legal-contents-label";

const remarkPlugins = [remarkGfm, remarkBareUrlQuotes];
const rehypePlugins = [rehypeSanitize];

function markdownComponents(headings: readonly LegalHeading[]): Components {
  const idByLine = new Map(headings.map(({ id, line }) => [line, id]));

  function SectionHeading({ children, node }: Readonly<SectionHeadingProps>) {
    const line = node?.position?.start.line;

    return (
      <Heading
        className="mt-7 mb-3.5 text-lg/6 tracking-snug outline-none"
        id={line === undefined ? undefined : idByLine.get(line)}
        level={2}
        tabIndex={-1}
      >
        {children}
      </Heading>
    );
  }

  return { a: MarketingProseAnchor, h2: SectionHeading, table: MarketingProseTable };
}

interface LegalContentsProps {
  headings: readonly LegalHeading[];
}

function LegalContents({ headings }: Readonly<LegalContentsProps>) {
  return (
    <JumpNav
      aria-labelledby={CONTENTS_LABEL_ID}
      className="top-site-header self-start py-10 max-lg:hidden lg:sticky"
    >
      <Text as="p" className="mb-2 text-label/5 font-medium text-fg-soft" id={CONTENTS_LABEL_ID}>
        On this page
      </Text>

      <ul className="flex flex-col gap-0.5">
        {headings.map(({ id, text }) => (
          <li className="flex" key={id}>
            <Link
              className={cn(
                "rounded-sm py-1 text-sm/5 text-fg-soft hover:text-fg",
                siteLinkFocusClassName,
              )}
              href={`#${id}`}
            >
              {text}
            </Link>
          </li>
        ))}
      </ul>
    </JumpNav>
  );
}

interface LegalDocumentProps {
  content: string;
  lastUpdated: string;
  title: string;
}

export function LegalDocument({ content, lastUpdated, title }: Readonly<LegalDocumentProps>) {
  const headings = legalHeadings(content);

  return (
    <div className="grid lg:grid-cols-[14.375rem_minmax(0,1fr)] lg:gap-12">
      <LegalContents headings={headings} />

      <article className={cn(marketingSurfaceClassName, "p-5 sm:px-13 sm:pt-11 sm:pb-13")}>
        <header>
          <Heading className={cn(marketingHeadingClassName(28, 36), "text-balance")} level={1}>
            {title}
          </Heading>
          <Text className="mt-4 text-fg-muted">Last updated {lastUpdated}</Text>
        </header>

        <div className={cn(marketingMarkdownClassName, "mt-6.5")}>
          <ReactMarkdown
            components={markdownComponents(headings)}
            rehypePlugins={rehypePlugins}
            remarkPlugins={remarkPlugins}
          >
            {content}
          </ReactMarkdown>
        </div>
      </article>
    </div>
  );
}
