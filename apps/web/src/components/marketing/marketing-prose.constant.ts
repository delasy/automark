import { cn } from "@huglead/ui";

export const marketingMarkdownClassName = cn(
  "text-prose/6.25 text-fg-soft",
  "[&>*:first-child]:mt-0 [&>*:last-child]:mb-0",
  "[&_em]:italic [&_strong]:font-semibold [&_strong]:text-fg",
  "[&_hr]:my-7 [&_hr]:border-border",
  "[&_p]:my-3.5",
  "[&_h3]:mt-6 [&_h3]:mb-2 [&_h3]:text-base/6 [&_h3]:font-semibold [&_h3]:text-fg",
  "[&_ul]:my-3.5 [&_ul]:list-['']",
  "[&_ul>li]:relative [&_ul>li]:pl-4.5 [&_ul>li]:before:absolute [&_ul>li]:before:top-2.25",
  "[&_ul>li]:before:left-0 [&_ul>li]:before:size-1.5 [&_ul>li]:before:rounded-full",
  "[&_ul>li]:before:bg-accent",
  "[&_ol]:my-3.5 [&_ol]:list-decimal [&_ol]:pl-5.5 [&_ol>li]:marker:text-fg-muted",
  "[&_li]:my-2 [&_li]:text-prose/6 [&_li:last-child]:mb-0 [&_li>ol]:my-2 [&_li>ul]:my-2",
  "[&_blockquote]:my-3.5 [&_blockquote]:border-l-2 [&_blockquote]:border-border-strong",
  "[&_blockquote]:pl-4",
  "[&_code]:rounded-chip [&_code]:bg-bg-hover [&_code]:px-1.25 [&_code]:py-0.5",
  "[&_code]:font-mono [&_code]:text-[0.875em] [&_code]:text-fg",
);
