import {
  analyticsCtaLocations,
  analyticsCtas,
  type CtaClickedProperties,
} from "@huglead/shared/constants";
import * as z from "zod";

export type { CtaClickedProperties } from "@huglead/shared/constants";

export interface AnalyticsCtaAttributes {
  "data-analytics-cta": CtaClickedProperties["cta"];
  "data-analytics-location": CtaClickedProperties["location"];
}

export const ANALYTICS_CTA_SELECTOR = "[data-analytics-cta]";

export function analyticsCtaAttributes({
  cta,
  location,
}: CtaClickedProperties): AnalyticsCtaAttributes {
  return {
    "data-analytics-cta": cta,
    "data-analytics-location": location,
  };
}

const CtaDatasetSchema = z.object({
  analyticsCta: z.enum(analyticsCtas),
  analyticsLocation: z.enum(analyticsCtaLocations),
});

export function readAnalyticsCta(element: HTMLElement): CtaClickedProperties | null {
  const parsed = CtaDatasetSchema.safeParse({ ...element.dataset });

  if (!parsed.success) {
    return null;
  }

  const { analyticsCta: cta, analyticsLocation: location } = parsed.data;

  return { cta, location };
}
