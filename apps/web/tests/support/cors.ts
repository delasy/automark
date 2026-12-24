import { webOrigin } from "../ports";

export const CORS_HEADERS = {
  "access-control-allow-credentials": "true",
  "access-control-allow-origin": webOrigin,
};
