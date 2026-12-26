import { cdnOrigins } from "@huglead/shared/constants";
import type { NextConfig } from "next";
import path from "node:path";

const appDir = import.meta.dirname;

function apiOrigins(): string[] {
  const apiUrl = process.env["NEXT_PUBLIC_API_URL"];

  if (apiUrl === undefined || apiUrl === "") {
    return [];
  }

  try {
    return [new URL(apiUrl).origin];
  } catch {
    return [];
  }
}

function apiConnectSources(): string[] {
  return apiOrigins().flatMap((origin) => [origin, origin.replace(/^http/, "ws")]);
}

function r2StorageSources(): string[] {
  const account = process.env["NEXT_PUBLIC_R2_ACCOUNT_ID"];
  const buckets = process.env["NEXT_PUBLIC_R2_BUCKETS"];

  if (account === undefined || account === "" || buckets === undefined || buckets === "") {
    return [];
  }

  return buckets
    .split(",")
    .map((bucket) => bucket.trim())
    .filter((bucket) => bucket !== "")
    .map((bucket) => `https://${bucket}.${account}.r2.cloudflarestorage.com`);
}

function devTunnelOrigins(): string[] {
  const configured = process.env.ALLOWED_DEV_ORIGINS;

  if (configured === undefined) {
    return [];
  }

  return configured
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin !== "");
}

const googleTagManagerSource = "https://www.googletagmanager.com";

const googleTagSources = [
  googleTagManagerSource,
  "https://www.google-analytics.com",
  "https://region1.google-analytics.com",
  "https://analytics.google.com",
  "https://region1.analytics.google.com",
  "https://stats.g.doubleclick.net",
];

const cdnSources: readonly string[] = cdnOrigins;
const r2Sources = r2StorageSources();

const contentSecurityPolicy = [
  "default-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  [
    "img-src",
    "'self'",
    "data:",
    "blob:",
    ...apiOrigins(),
    ...cdnSources,
    ...r2Sources,
    "https://cdn.paddle.com",
    ...googleTagSources,
  ].join(" "),
  ["media-src", "'self'", "blob:", ...cdnSources].join(" "),
  "font-src 'self'",
  "style-src 'self' 'unsafe-inline' https://cdn.paddle.com https://sandbox-cdn.paddle.com",
  [
    "script-src",
    "'self'",
    "'unsafe-inline'",
    "https://cdn.paddle.com",
    "https://challenges.cloudflare.com",
    "https://public.profitwell.com",
    "https://sandbox-cdn.paddle.com",
    "https://static.cloudflareinsights.com",
    googleTagManagerSource,
  ].join(" "),
  "worker-src 'self' blob:",
  "frame-src 'self' https://challenges.cloudflare.com https://buy.paddle.com https://sandbox-buy.paddle.com",
  [
    "connect-src",
    "'self'",
    ...apiConnectSources(),
    ...cdnSources,
    ...r2Sources,
    "https://cdn.paddle.com",
    "https://sandbox-cdn.paddle.com",
    "https://checkout-service.paddle.com",
    "https://sandbox-checkout-service.paddle.com",
    ...googleTagSources,
    "https://www.google.com",
    "https://ad.doubleclick.net",
  ].join(" "),
].join("; ");

const nextConfig: NextConfig = {
  transpilePackages: ["@huglead/ui", "@huglead/shared"],
  poweredByHeader: false,
  productionBrowserSourceMaps: true,
  agentRules: false,
  allowedDevOrigins: ["huglead.localhost", "*.huglead.localhost", ...devTunnelOrigins()],
  experimental: {
    optimizePackageImports: ["@heroicons/react/16/solid", "@heroicons/react/24/outline"],
    staleTimes: { static: 1800 },
    turbopackFileSystemCacheForDev: false,
  },
  turbopack: {
    root: path.join(appDir, "../.."),
    ignoreIssue: [{ path: "**/landing/photos/*.avif", title: /AVIF image not supported/ }],
  },
  images: {
    qualities: [75, 85],
    remotePatterns: cdnSources.map((origin) => ({
      protocol: "https" as const,
      hostname: new URL(origin).hostname,
      pathname: "/**",
    })),
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          { key: "Content-Security-Policy-Report-Only", value: contentSecurityPolicy },
        ],
      },
    ];
  },
};

export default nextConfig;
