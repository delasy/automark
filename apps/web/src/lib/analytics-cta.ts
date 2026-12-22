import {
  analyticsCtaLocations,
  analyticsCtas,
  planKeys,
  type CtaClickedProperties,
  type TeamPlanKey,
} from "@automark/shared/constants";
import * as z from "zod";

export type { CtaClickedProperties } from "@automark/shared/constants";

export interface AnalyticsCtaAttributes {
  "data-analytics-cta": CtaClickedProperties["cta"];
  "data-analytics-location": CtaClickedProperties["location"];
  "data-analytics-plan"?: TeamPlanKey;
}

export const ANALYTICS_CTA_SELECTOR = "[data-analytics-cta]";

export function analyticsCtaAttributes({
  cta,
  location,
  plan,
}: CtaClickedProperties): AnalyticsCtaAttributes {
  return {
    "data-analytics-cta": cta,
    "data-analytics-location": location,
    ...(plan === undefined ? {} : { "data-analytics-plan": plan }),
  };
}

const CtaDatasetSchema = z.object({
  analyticsCta: z.enum(analyticsCtas),
  analyticsLocation: z.enum(analyticsCtaLocations),
  analyticsPlan: z.enum(planKeys).optional(),
});

export function readAnalyticsCta(element: HTMLElement): CtaClickedProperties | null {
  const parsed = CtaDatasetSchema.safeParse({ ...element.dataset });

  if (!parsed.success) {
    return null;
  }

  const { analyticsCta: cta, analyticsLocation: location, analyticsPlan: plan } = parsed.data;

  return plan === undefined ? { cta, location } : { cta, location, plan };
}
