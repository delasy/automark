import { cn } from "@automark/ui";
import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Space_Grotesk } from "next/font/google";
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
  display: "swap",
});

const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space-grotesk",
  weight: ["500", "700"],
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
      className={cn(
        geistSans.variable,
        geistMono.variable,
        spaceGrotesk.variable,
        "motion-safe:scroll-smooth",
      )}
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
