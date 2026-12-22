import { httpStatus } from "@automark/shared/constants";
import type { Context, Input } from "hono";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { addRequestLineFields } from "../lib/request-timing.js";
import type { PaddleBuyer } from "../services/paddle-account.service.js";
import type { TeamWithMembership } from "../services/team.service.js";

interface PaddleCheckoutInput<TBody> extends Input {
  in: { param: { teamId: string }; json: TBody };
  out: { param: { teamId: string }; json: TBody };
}

export interface PaddleCheckoutHandlerOptions<TBody, TResult> {
  guard: (c: Context<AppEnv>, teamId: string) => Promise<TeamWithMembership>;
  start: (teamId: string, body: TBody, buyer: PaddleBuyer) => Promise<TResult>;
}

export const paddleCheckoutOkDescription =
  "Paddle transaction created; open the inline checkout with the returned id";

export function makePaddleCheckoutHandler<TBody, TResult>({
  guard,
  start,
}: PaddleCheckoutHandlerOptions<TBody, TResult>) {
  return async (c: Context<AppEnv, string, PaddleCheckoutInput<TBody>>) => {
    const { teamId } = c.req.valid("param");
    const body = c.req.valid("json");

    addRequestLineFields({ teamId });

    await guard(c, teamId);
    const buyer = requireUser(c);

    const result = await start(teamId, body, {
      id: buyer.id,
      email: buyer.email,
      name: buyer.name,
    });

    return c.json({ success: true as const, data: result }, httpStatus.OK);
  };
}
