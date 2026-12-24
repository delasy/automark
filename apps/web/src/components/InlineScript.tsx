"use client";

interface InlineScriptProps {
  html: string;
}

export function InlineScript({ html }: Readonly<InlineScriptProps>) {
  return (
    <script
      dangerouslySetInnerHTML={{ __html: html }}
      suppressHydrationWarning
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
    />
  );
}
