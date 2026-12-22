import {
  durableObjectAction,
  durableObjectPayload,
  durableObjectReply,
  durableObjectUnknownAction,
} from "@automark/shared/utils";
import { DurableObject } from "cloudflare:workers";
import * as z from "zod";

const CLAIM_KEY = "claim";

const ClaimRequestSchema = z.object({
  ttlMs: z.number().int().positive(),
  value: z.string().default("1"),
});

const ReleaseRequestSchema = z.object({
  value: z.string().optional(),
});

interface ClaimState {
  expiresAt: number;
  value: string;
}

export class ClaimsDO extends DurableObject {
  public async fetch(request: Request): Promise<Response> {
    const action = durableObjectAction(request);

    if (action === "claim") {
      return durableObjectReply(
        await this.claim(await durableObjectPayload(request, ClaimRequestSchema)),
      );
    }

    if (action === "read") {
      return durableObjectReply({ value: await this.read() });
    }

    if (action === "release") {
      await this.release(await durableObjectPayload(request, ReleaseRequestSchema));
      return durableObjectReply({});
    }

    return durableObjectUnknownAction(action);
  }

  public async alarm(): Promise<void> {
    const claim = await this.ctx.storage.get<ClaimState>(CLAIM_KEY);

    if (claim === undefined || claim.expiresAt <= Date.now()) {
      await this.ctx.storage.deleteAll();
      return;
    }

    await this.ctx.storage.setAlarm(claim.expiresAt);
  }

  private async claim(request: z.infer<typeof ClaimRequestSchema>): Promise<{ claimed: boolean }> {
    const now = Date.now();
    const stored = await this.ctx.storage.get<ClaimState>(CLAIM_KEY);

    if (stored !== undefined && stored.expiresAt > now) {
      return { claimed: false };
    }

    const expiresAt = now + request.ttlMs;

    await this.ctx.storage.put<ClaimState>(CLAIM_KEY, { expiresAt, value: request.value });
    await this.ctx.storage.setAlarm(expiresAt);

    return { claimed: true };
  }

  private async read(): Promise<string | null> {
    const stored = await this.ctx.storage.get<ClaimState>(CLAIM_KEY);

    if (stored === undefined || stored.expiresAt <= Date.now()) {
      return null;
    }

    return stored.value;
  }

  private async release(request: z.infer<typeof ReleaseRequestSchema>): Promise<void> {
    if (request.value === undefined) {
      await this.ctx.storage.delete(CLAIM_KEY);
      return;
    }

    const stored = await this.ctx.storage.get<ClaimState>(CLAIM_KEY);

    if (stored !== undefined && stored.value === request.value) {
      await this.ctx.storage.delete(CLAIM_KEY);
    }
  }
}
