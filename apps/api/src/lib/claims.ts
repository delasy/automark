import {
  callDurableObject,
  EmptyReplySchema,
  type DurableObjectFetchStub,
} from "@automark/shared/utils";
import * as z from "zod";
import { bindings, durableObject } from "../bindings.js";

const ClaimReplySchema = z.object({ claimed: z.boolean() });
const ValueReplySchema = z.object({ value: z.string().nullable() });

function claimStub(key: string): DurableObjectFetchStub {
  return durableObject(bindings.CLAIMS, key);
}

export async function claimOnce(key: string, ttlMs: number, value = "1"): Promise<boolean> {
  const reply = await callDurableObject(
    claimStub(key),
    "claim",
    { ttlMs, value },
    ClaimReplySchema,
  );

  return reply.claimed;
}

export async function readClaim(key: string): Promise<string | null> {
  const reply = await callDurableObject(claimStub(key), "read", {}, ValueReplySchema);
  return reply.value;
}

export async function releaseClaim(key: string, value?: string): Promise<void> {
  await callDurableObject(claimStub(key), "release", { value }, EmptyReplySchema);
}
