import { defaultTrackedEvents } from "@huglead/shared/constants";
import type { ProductDto } from "@huglead/shared/dtos";
import { buyingMoments, type BuyingEvent } from "./buying-moments";
import type { Competitor } from "./competitors";
import {
  draftedTargeting,
  hasTargets,
  storedTargeting,
  targetFields,
  type Targeting,
  type TargetingChanges,
} from "./targeting-draft";

type Effect = string | null;

interface TargetingEffectsInput {
  changes: TargetingChanges | null;
  isLapsed: boolean;
  product: ProductDto;
}

const OPENING_EVENTS: readonly BuyingEvent[] = ["job_opening", "hiring_surge"];

function without<Item>(items: readonly Item[], others: readonly Item[]): Item[] {
  const known = new Set(others.map((item) => JSON.stringify(item)));
  return items.filter((item) => !known.has(JSON.stringify(item)));
}

function labelsOf(events: readonly BuyingEvent[]): string {
  return events.map((event) => buyingMoments[event].label).join(", ");
}

function mayBeUnchosen({ trackedEvents }: Targeting): boolean {
  return JSON.stringify(trackedEvents) === JSON.stringify(defaultTrackedEvents);
}

function customerEffects(stored: Targeting, wanted: Targeting, areTargetsNew: boolean): Effect[] {
  const { competitors, exclusions, keywords, trackedEvents } = stored;
  const skipsMore = without(wanted.exclusions, exclusions).length > 0;
  const skipsLess = without(exclusions, wanted.exclusions).length > 0;
  const startsEventsOver = trackedEvents.length > 0 && !mayBeUnchosen(stored);

  return [
    areTargetsNew && hasTargets(wanted) ? "New leads have to fit." : null,
    areTargetsNew && !hasTargets(wanted) ? "Anyone who shows a need can be a new lead." : null,
    skipsMore ? "New leads with the words you added are skipped." : null,
    skipsLess ? "The words you removed no longer rule anyone out." : null,
    areTargetsNew || skipsMore ? "The leads already in your list stay." : null,
    hasTargets(stored) && (areTargetsNew || skipsLess)
      ? "Leads that were hidden and fit now come back."
      : null,
    areTargetsNew
      ? "Searches on Reddit, X and LinkedIn that brought leads keep running. Huglead replaces the others it planned, usually within about 10 minutes."
      : null,
    areTargetsNew && keywords.length + competitors.length > 0
      ? "Your keywords and competitors stay."
      : null,
    areTargetsNew && startsEventsOver
      ? `These start over with the new targets: ${labelsOf(trackedEvents)}.`
      : null,
  ];
}

function eventEffects(stored: Targeting, { trackedEvents }: Targeting): Effect[] {
  const started = without(trackedEvents, stored.trackedEvents);
  const stopped = without(stored.trackedEvents, trackedEvents);
  const isChanged = started.length + stopped.length > 0;
  const followsHiring = OPENING_EVENTS.some((event) => trackedEvents.includes(event));

  return [
    started.length > 0 ? `Huglead starts looking for: ${labelsOf(started)}.` : null,
    stopped.length > 0 ? `Huglead stops looking for: ${labelsOf(stopped)}.` : null,
    isChanged && mayBeUnchosen(stored) && !followsHiring
      ? "Huglead follows news about companies that are hiring only while Job opening or Several openings is on."
      : null,
  ];
}

function keywordEffects(stored: Targeting, { keywords }: Targeting): Effect[] {
  return [
    without(keywords, stored.keywords).length > 0
      ? "Searches for the keywords you added start on Reddit, X and LinkedIn, from the top, as long as there is room."
      : null,
    without(stored.keywords, keywords).length > 0
      ? "Searches for the keywords you removed stop."
      : null,
  ];
}

function isWatchable({ linkedinUrl, xHandle }: Competitor): boolean {
  return linkedinUrl !== null || xHandle !== null;
}

function competitorEffects(stored: Targeting, { competitors }: Targeting): Effect[] {
  const added = without(competitors, stored.competitors);
  const removed = without(stored.competitors, competitors);

  return [
    added.some(({ linkedinUrl }) => linkedinUrl !== null)
      ? "Huglead starts watching who engages on LinkedIn with the competitors you added."
      : null,
    removed.some(isWatchable) ? "Huglead stops watching the competitors you removed." : null,
  ];
}

function unwatchedEffect(stored: Targeting, wanted: Targeting, isLapsed: boolean): Effect {
  const names = without(wanted.competitors, stored.competitors)
    .filter((competitor) => !isWatchable(competitor))
    .map(({ name }) => name);
  const remedy = isLapsed
    ? "Paste its page instead."
    : "Choose the company from the list instead, or paste its page.";

  return names.length === 0
    ? null
    : `Without a LinkedIn page, Huglead can't watch: ${names.join(", ")}. ${remedy}`;
}

export function targetingEffects({
  changes,
  isLapsed,
  product,
}: Readonly<TargetingEffectsInput>): string[] {
  if (changes === null) {
    return [];
  }

  const stored = storedTargeting(product);
  const wanted = draftedTargeting(stored, { typed: {}, values: changes });
  const areTargetsNew = targetFields.some((field) => changes[field] !== undefined);
  const isSearching = product.status === "ready" && !isLapsed;
  const searchEffects = isSearching
    ? [
        ...customerEffects(stored, wanted, areTargetsNew),
        ...eventEffects(stored, wanted),
        ...keywordEffects(stored, wanted),
        ...competitorEffects(stored, wanted),
      ]
    : [];

  return [...searchEffects, unwatchedEffect(stored, wanted, isLapsed)].filter(
    (effect) => effect !== null,
  );
}
