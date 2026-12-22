import * as z from "zod";

if (typeof window !== "undefined") {
  z.config({ jitless: true });
}
