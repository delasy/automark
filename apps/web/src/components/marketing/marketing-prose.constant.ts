import { cn } from "@automark/ui";

export const marketingReadingColumnClassName = cn("max-w-170");

export const marketingProseClassName = cn(
  "text-base/6 text-fg",
  "[&>*:first-child]:mt-0",
  "[&_em]:italic [&_strong]:font-semibold [&_strong]:text-fg",
  "[&_hr]:my-8 [&_hr]:border-border",
);

export const marketingMarkdownClassName = cn(
  marketingProseClassName,
  "[&_p]:my-4 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0",
  "[&_h2]:mt-10 [&_h2]:mb-3 [&_h2]:font-sans [&_h2]:text-heading-24 [&_h2]:font-semibold",
  "[&_h2]:tracking-heading [&_h2]:text-fg",
  "[&_h3]:mt-6 [&_h3]:mb-2 [&_h3]:font-sans [&_h3]:text-heading-20 [&_h3]:font-semibold",
  "[&_h3]:tracking-display [&_h3]:text-fg",
  "[&_ul]:my-4 [&_ul]:list-disc [&_ul]:pl-6",
  "[&_ol]:my-4 [&_ol]:list-decimal [&_ol]:pl-6",
  "[&_li]:my-1.5 [&_li]:marker:text-fg-muted [&_li>ol]:my-1.5 [&_li>ul]:my-1.5",
  "[&_blockquote]:my-4 [&_blockquote]:border-l-2 [&_blockquote]:border-border-strong",
  "[&_blockquote]:pl-4 [&_blockquote]:text-fg-muted",
  "[&_code]:rounded-sm [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.875em]",
  "[&_code]:text-fg [&_code]:inset-ring [&_code]:inset-ring-border",
);
