declare module "cloudflare:workers" {
  export class DurableObject<E = unknown> {
    protected ctx: import("@cloudflare/workers-types").DurableObjectState;
    protected env: E;
    public constructor(ctx: import("@cloudflare/workers-types").DurableObjectState, env: E);
  }
}
