import * as z from "zod";
import { profileConstants } from "./profile/constants.js";

export const MAX_SIGNALS_PER_GRADE = 20;

const IdSchema = z.string().min(1);

const CurrentMessageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("profile.build"),
    productId: IdSchema,
    startedAt: z.iso.datetime().optional(),
  }),
  z.object({
    type: z.literal("customer.write"),
    productId: IdSchema,
    startedAt: z.iso.datetime(),
  }),
  z.object({
    type: z.literal("searches.extend"),
    productId: IdSchema,
    round: z.int().min(2).max(profileConstants.searchRounds),
    queryIds: z.array(IdSchema).min(1),
  }),
  z.object({
    type: z.literal("searches.replan"),
    productId: IdSchema,
    changedAt: z.iso.datetime(),
  }),
  z.object({ type: z.literal("events.plan"), productId: IdSchema }),
  z.object({ type: z.literal("accounts.sync"), productId: IdSchema }),
  z.object({
    type: z.literal("targeting.apply"),
    productId: IdSchema,
    changedAt: z.iso.datetime(),
    addedCompetitors: z.array(z.string()),
    addedKeywords: z.array(z.string()),
    haveTargetsChanged: z.boolean(),
    removedCompetitors: z.array(z.string()),
    removedKeywords: z.array(z.string()),
  }),
  z.object({ type: z.literal("query.poll"), queryId: IdSchema }),
  z.object({ type: z.literal("query.collect"), queryId: IdSchema, externalRunId: IdSchema }),
  z.object({
    type: z.literal("signals.grade"),
    productId: IdSchema,
    signalIds: z.array(IdSchema).min(1).max(MAX_SIGNALS_PER_GRADE),
  }),
  z.object({
    type: z.literal("lead.enrich"),
    leadId: IdSchema,
    companyWaits: z.int().nonnegative().optional(),
    isRepeat: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("lead.draft"),
    leadId: IdSchema,
    waits: z.int().nonnegative().optional(),
  }),
  z.object({ type: z.literal("rejection.changed"), leadId: IdSchema }),
  z.object({ type: z.literal("digest.send"), organizationId: IdSchema }),
]);

const FormerDigestMessageSchema = z
  .object({ type: z.literal("digest.send"), teamId: IdSchema })
  .transform(({ teamId, type }) => ({ type, organizationId: teamId }));

export const EngineMessageSchema = z.union([CurrentMessageSchema, FormerDigestMessageSchema]);

export type EngineMessage = z.infer<typeof EngineMessageSchema>;
export type EngineMessageType = EngineMessage["type"];
export type EngineMessageOf<T extends EngineMessageType> = Extract<EngineMessage, { type: T }>;
