import { claimPlaces, releasePlaces } from "../../lib/claim-places.js";
import { reportFailure } from "../report-failure.js";
import { draftingConstants } from "./constants.js";
import type { LeadDraft } from "./draft.js";
import { writeMessages, type WriteOptions, type WrittenMessages } from "./write-messages.js";

const { writerPlaceMs, writerPlaces } = draftingConstants;

export async function writeInTurn(
  draft: LeadDraft,
  options: WriteOptions,
): Promise<WrittenMessages | null> {
  const { id: leadId } = draft.lead;
  const channels = draft.tasks.map(({ channel }) => channel).join("+");
  const places = await claimPlaces(
    [
      { count: 1, key: `engine:draft:${leadId}:${channels}`, lifetimeMs: writerPlaceMs },
      { count: writerPlaces, key: "engine:writer", lifetimeMs: writerPlaceMs },
    ],
    { id: leadId },
  );

  if (places === null) {
    return null;
  }

  try {
    return await writeMessages(draft, options);
  } finally {
    await reportFailure("writer_place", () => releasePlaces(places), { leadId });
  }
}
