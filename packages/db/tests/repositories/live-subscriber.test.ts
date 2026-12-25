import { OrganizationPlanStatusSchema, ProductStatusSchema } from "@huglead/storage-values";
import { describe, expect, it } from "vitest";
import { SignalGradeRepository } from "../../src/repositories/signal-grade.repository.js";
import { SignalQueryRepository } from "../../src/repositories/signal-query.repository.js";
import {
  seedOrganization,
  seedProduct,
  seedQuery,
  seedSignal,
  seedSubscription,
} from "../helpers/d1-fixtures.js";
import { useScratchPrisma } from "../helpers/scratch-d1.js";

const d1 = useScratchPrisma();
const TEST_TIMEOUT_MS = 60_000;

const NOW = new Date("2026-06-02T00:00:00.000Z");
const PAYING = ["trialing", "active", "past_due"];
const PREVIEWS = {
  none: null,
  ended: NOW,
  open: new Date(NOW.getTime() + 1),
} as const;
const PREVIEW_STATES = ["none", "ended", "open"] as const;

const states = [false, true].flatMap((dropped) =>
  ProductStatusSchema.options.flatMap((product) =>
    [false, true].flatMap((deleted) =>
      [null, ...OrganizationPlanStatusSchema.options].flatMap((subscription) =>
        (subscription === null ? PREVIEW_STATES : (["open"] as const)).map((preview) => ({
          dropped,
          product,
          deleted,
          subscription,
          preview,
        })),
      ),
    ),
  ),
);

function isLive(state: (typeof states)[number]): boolean {
  const { deleted, dropped, preview, product, subscription } = state;
  const hasAccess = subscription === null ? preview === "open" : PAYING.includes(subscription);

  return !dropped && product !== "paused" && !deleted && hasAccess;
}

describe("a live subscriber on D1", () => {
  it(
    "is the same for keeping a search active and for grading what it finds, in every state",
    async () => {
      const live = states.flatMap((state, index) => (isLive(state) ? [String(index)] : []));
      await seedQuery(d1.client, "shared");
      await seedSignal(d1.client, "s_1", { postedAt: NOW });
      await d1.client.querySignal.create({ data: { queryId: "shared", signalId: "s_1" } });

      const seedState = async (state: (typeof states)[number], index: number) => {
        const id = String(index);
        await seedOrganization(d1.client, id, { deletedAt: state.deleted ? NOW : null });
        await seedProduct(d1.client, id, id, {
          previewEndsAt: PREVIEWS[state.preview],
          status: state.product,
        });
        await seedQuery(d1.client, id);

        if (state.subscription !== null) {
          await seedSubscription(d1.client, id, { status: state.subscription });
        }

        for (const queryId of [id, "shared"]) {
          await d1.client.productQuery.create({
            data: {
              organizationId: id,
              productId: id,
              queryId,
              droppedAt: state.dropped ? NOW : null,
            },
          });
        }
      };
      await Promise.all(states.map(seedState));

      await new SignalQueryRepository(d1.client).syncStatuses({
        now: NOW,
        previewEndsAfter: NOW,
      });
      await new SignalGradeRepository(d1.client).createPending({
        now: NOW,
        postedAfter: NOW,
        previewEndsAfter: NOW,
        queryId: "shared",
      });

      const active = await d1.client.signalQuery.findMany({
        where: { status: "active", id: { not: "shared" } },
      });
      const graded = await d1.client.signalGrade.findMany();
      expect(live).toHaveLength(12);
      expect(active.map(({ id }) => id).toSorted()).toEqual(live.toSorted());
      expect(graded.map(({ productId }) => productId).toSorted()).toEqual(live.toSorted());
    },
    TEST_TIMEOUT_MS,
  );
});
