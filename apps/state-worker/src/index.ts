export { ClaimsDO } from "./durable-objects/claims.do.js";
export { RateLimiterDO } from "./durable-objects/rate-limiter.do.js";

export default {
  fetch(): Response {
    return new Response(null, { status: 404 });
  },
};
