import type { DurableObjectState } from "@cloudflare/workers-types";

export class DurableObject<E = unknown> {
  protected ctx: DurableObjectState;

  protected env: E;

  public constructor(ctx: DurableObjectState, env: E) {
    this.ctx = ctx;
    this.env = env;
  }
}
