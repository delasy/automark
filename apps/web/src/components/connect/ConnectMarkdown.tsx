import { cn } from "@huglead/ui";
import type { ComponentProps } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import { marketingMarkdownClassName } from "../marketing/marketing-prose.constant";
import { MarketingProseAnchor } from "../marketing/MarketingProseAnchor";

interface ConnectMarkdownProps {
  children: string;
  className?: string;
}

export function NewTabAnchor(props: Readonly<ComponentProps<typeof MarketingProseAnchor>>) {
  return <MarketingProseAnchor {...props} target="_blank" />;
}

const components: Components = { a: NewTabAnchor };

export function ConnectMarkdown({ children, className }: Readonly<ConnectMarkdownProps>) {
  return (
    <div className={cn(marketingMarkdownClassName, className)}>
      <ReactMarkdown components={components}>{children}</ReactMarkdown>
    </div>
  );
}
