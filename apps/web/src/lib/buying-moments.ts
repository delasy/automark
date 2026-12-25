import type { ProductDto } from "@huglead/shared/dtos";

export type BuyingEvent = ProductDto["trackedEvents"][number];

interface BuyingMoment {
  description: string;
  label: string;
}

export const buyingEvents: readonly BuyingEvent[] = [
  "funding",
  "job_change",
  "decision_maker",
  "job_opening",
  "hiring_surge",
];

export const buyingMoments: Readonly<Record<BuyingEvent, BuyingMoment>> = {
  funding: { description: "A company just raised money.", label: "Funding" },
  job_change: { description: "A person you sell to just started a new role.", label: "New job" },
  decision_maker: {
    description: "A company that fits just got a new senior leader.",
    label: "New decision maker",
  },
  job_opening: {
    description: "A company is hiring for work your product helps with.",
    label: "Job opening",
  },
  hiring_surge: {
    description: "A company opened several such jobs within a month.",
    label: "Several openings",
  },
};

export function toggledEvent(chosen: readonly BuyingEvent[], toggled: BuyingEvent): BuyingEvent[] {
  return buyingEvents.filter((event) => chosen.includes(event) !== (event === toggled));
}
