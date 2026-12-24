import { cn } from "@huglead/ui";
import type { Metadata, Viewport } from "next";
import { AnalyticsLoader } from "../components/analytics/AnalyticsLoader";
import { ConsentProvider } from "../components/consent/ConsentProvider";
import { GtmScripts } from "../components/consent/GtmScripts";
import { InlineScript } from "../components/InlineScript";
import { clientEnv } from "../env/client";
import { brandDescription, brandTitle } from "../lib/brand";
import { sidebarCollapsedScript } from "../lib/sidebar-collapsed";
import { openGraphImages } from "../lib/site-url";
import { geistSans } from "./fonts";
import "./globals.css";
import { Providers } from "./providers";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  metadataBase: new URL(clientEnv.NEXT_PUBLIC_CDN_URL),
  title: brandTitle,
  description: brandDescription,
  openGraph: {
    images: openGraphImages,
    type: "website",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      className={cn(geistSans.variable, "motion-safe:scroll-smooth")}
      data-scroll-behavior="smooth"
      lang="en"
      suppressHydrationWarning
    >
      <head>
        <InlineScript html={sidebarCollapsedScript} />
      </head>

      <body>
        <GtmScripts />

        <Providers>
          <ConsentProvider>{children}</ConsentProvider>
          <AnalyticsLoader />
        </Providers>
      </body>
    </html>
  );
}
