import { createFactory } from "hono/factory";
import type { Session } from "./auth.js";

export interface AppEnv {
  Variables: {
    requestId: string;
    session: Session["session"] | null;
    user: Session["user"] | null;
  };
}

export const factory = createFactory<AppEnv>();
