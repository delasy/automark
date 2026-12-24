import type { D1Database } from "@cloudflare/workers-types";
import { onceRefreshable } from "@huglead/async-utils";
import { PrismaD1 } from "@prisma/adapter-d1";
import path from "node:path";
import { useD1Source, type D1Adapter } from "./d1-client.js";
import { env } from "./env.js";
import { prisma } from "./index.js";

interface LocalD1 {
  database: D1Database;
  dispose: () => Promise<void>;
}

async function connectLocalD1(): Promise<LocalD1> {
  const { getPlatformProxy } = await import("wrangler");

  const proxy = await getPlatformProxy<{ DB: D1Database }>({
    configPath: path.join(import.meta.dirname, "..", "wrangler.jsonc"),
    persist: {
      path:
        env.LOCAL_D1_PERSIST_PATH ??
        path.join(import.meta.dirname, "..", "..", "..", ".wrangler", "state", "v3"),
    },
  });

  return {
    database: proxy.env.DB,
    dispose: () => proxy.dispose(),
  };
}

export const remoteDatabaseId: string | null = env.CLOUDFLARE_DATABASE_ID ?? null;

const localD1 = onceRefreshable(() => connectLocalD1());

async function resolveAdapter(): Promise<D1Adapter> {
  const { CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_D1_TOKEN, CLOUDFLARE_DATABASE_ID } = env;

  if (
    CLOUDFLARE_ACCOUNT_ID !== undefined &&
    CLOUDFLARE_D1_TOKEN !== undefined &&
    CLOUDFLARE_DATABASE_ID !== undefined
  ) {
    return new PrismaD1({
      CLOUDFLARE_ACCOUNT_ID,
      CLOUDFLARE_D1_TOKEN,
      CLOUDFLARE_DATABASE_ID,
    });
  }

  return new PrismaD1((await localD1()).database);
}

useD1Source(resolveAdapter);

export async function disconnectDatabase(): Promise<void> {
  await prisma.$disconnect();
  const resolved = localD1.clear();

  if (resolved === null) {
    return;
  }

  useD1Source(resolveAdapter);
  await (await resolved).dispose();
}

export * from "./index.js";
