declare module "cloudflare:workers" {
  export const env: import("./bindings.js").WorkerBindings;
  export function waitUntil(promise: Promise<unknown>): void;

  export class DurableObject<E = unknown> {
    protected ctx: import("@cloudflare/workers-types").DurableObjectState;
    protected env: E;
    public constructor(ctx: import("@cloudflare/workers-types").DurableObjectState, env: E);
  }
}
