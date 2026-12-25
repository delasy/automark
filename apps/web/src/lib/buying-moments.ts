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
  funding: {
    description: "News on the web about companies like your customers raising money.",
    label: "Funding",
  },
  job_change: {
    description: "People you sell to who started a new role in the last three months, on LinkedIn.",
    label: "New job",
  },
  decision_maker: {
    description:
      "Companies that fit and got a new senior leader in the last three months, on LinkedIn.",
    label: "New decision maker",
  },
  job_opening: {
    description: "Companies hiring for a role that shows they will soon need you, on LinkedIn.",
    label: "Job opening",
  },
  hiring_surge: {
    description:
      "Companies that post three or more different jobs like that in a month, on LinkedIn.",
    label: "Several openings",
  },
};

export function toggledEvent(chosen: readonly BuyingEvent[], toggled: BuyingEvent): BuyingEvent[] {
  return buyingEvents.filter((event) => chosen.includes(event) !== (event === toggled));
}
