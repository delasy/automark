import { cn } from "@huglead/ui";
import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import { AnalyticsLoader } from "../components/analytics/AnalyticsLoader";
import { ConsentProvider } from "../components/consent/ConsentProvider";
import { GtmScripts } from "../components/consent/GtmScripts";
import { clientEnv } from "../env/client";
import { brandDescription, brandTitle } from "../lib/brand";
import { sidebarCollapsedScript } from "../lib/sidebar-collapsed";
import { openGraphImages } from "../lib/site-url";
import "./globals.css";
import { Providers } from "./providers";

const geistSans = Geist({
  subsets: ["latin"],
  variable: "--font-geist-sans",
  weight: ["400", "500", "600"],
  display: "swap",
});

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
        <script dangerouslySetInnerHTML={{ __html: sidebarCollapsedScript }} />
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
