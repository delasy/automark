import { inject } from "vitest";

export interface LocalD1Copies {
  root: string;
  template: string;
}

declare module "vitest" {
  export interface ProvidedContext {
    localD1: LocalD1Copies;
  }
}

export function localD1Copies(): LocalD1Copies {
  return inject("localD1");
}
