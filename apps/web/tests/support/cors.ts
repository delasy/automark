import { webOrigin } from "../ports";

/** A mocked api answer needs these, or the browser hides it from the page. */
export const CORS_HEADERS = {
  "access-control-allow-credentials": "true",
  "access-control-allow-origin": webOrigin,
};
