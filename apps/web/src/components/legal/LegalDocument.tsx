import { cn, Heading, Text } from "@huglead/ui";
import ReactMarkdown, { type Components } from "react-markdown";
import rehypeSanitize from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import remarkBareUrlQuotes from "../../lib/remark-bare-url-quotes";
import { MarketingHeaderBand } from "../marketing/MarketingHeaderBand";
import { MarketingPageBlock } from "../marketing/MarketingPageBlock";
import { MarketingProseAnchor } from "../marketing/MarketingProseAnchor";
import { MarketingProseTable } from "../marketing/MarketingProseTable";
import { marketingMarkdownClassName } from "../marketing/marketing-prose.constant";
import {
  marketingEyebrowClassName,
  marketingHeadingClassName,
  marketingMetaClassName,
} from "../marketing/marketing-type.constant";

interface LegalDocumentProps {
  content: string;
  eyebrow?: string;
  lastUpdated: string;
  title: string;
}

const remarkPlugins = [remarkGfm, remarkBareUrlQuotes];
const rehypePlugins = [rehypeSanitize];

const components: Components = {
  a: MarketingProseAnchor,
  table: MarketingProseTable,
};

export function LegalDocument({
  content,
  eyebrow,
  lastUpdated,
  title,
}: Readonly<LegalDocumentProps>) {
  return (
    <article>
      <MarketingHeaderBand as="header">
        {eyebrow === undefined ? null : (
          <Text className={cn(marketingEyebrowClassName, "mb-4")}>{eyebrow}</Text>
        )}
        <Heading className={cn(marketingHeadingClassName(32, 40), "text-balance")} level={1}>
          {title}
        </Heading>
        <Text as="p" className={cn(marketingMetaClassName, "mt-3")}>
          Last updated: {lastUpdated}
        </Text>
      </MarketingHeaderBand>

      <MarketingPageBlock as="div">
        <div className={marketingMarkdownClassName}>
          <ReactMarkdown
            components={components}
            rehypePlugins={rehypePlugins}
            remarkPlugins={remarkPlugins}
          >
            {content}
          </ReactMarkdown>
        </div>
      </MarketingPageBlock>
    </article>
  );
}
