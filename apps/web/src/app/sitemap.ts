import { routes } from "@huglead/shared/constants";
import type { MetadataRoute } from "next";
import { siteUrl } from "../lib/site-url";

type SitemapEntry = Pick<MetadataRoute.Sitemap[number], "changeFrequency" | "priority"> & {
  path: string;
};

const SITEMAP_ENTRIES: ReadonlyArray<SitemapEntry> = [
  { path: routes.home, changeFrequency: "monthly", priority: 1 },
  { path: routes.pricing, changeFrequency: "monthly", priority: 0.8 },
  { path: routes.connect, changeFrequency: "monthly", priority: 0.8 },
  { path: routes.changelog, changeFrequency: "weekly", priority: 0.6 },
  { path: routes.privacy, changeFrequency: "yearly", priority: 0.3 },
  { path: routes.terms, changeFrequency: "yearly", priority: 0.3 },
  { path: routes.refunds, changeFrequency: "yearly", priority: 0.3 },
];

export default function sitemap(): MetadataRoute.Sitemap {
  return SITEMAP_ENTRIES.map((entry) => ({
    url: siteUrl(entry.path),
    changeFrequency: entry.changeFrequency,
    priority: entry.priority,
  }));
}
