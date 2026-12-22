import type { D1Database } from "@cloudflare/workers-types";
import type { PrismaClient } from "@prisma/client";
import { createPrismaClient, observeD1Queries, useD1Binding } from "../../src/d1-client.js";

interface FixtureEnv {
  DB: D1Database;
}

const TIMER_DELAY_MS = 400;
const LEAVE_AFTER_MS = 50;

const realSetTimeout = globalThis.setTimeout;

Object.assign(globalThis, {
  setTimeout: (run: () => void, delayMs = 0) => realSetTimeout(run, delayMs + TIMER_DELAY_MS),
});

let client: PrismaClient | null = null;
let queries = 0;
let startedLookUps = 0;

observeD1Queries(() => {
  queries += 1;
});

function connect(env: FixtureEnv): PrismaClient {
  if (client === null) {
    useD1Binding(env.DB);
    client = createPrismaClient();
  }

  return client;
}

function isMissingTable(err: unknown): boolean {
  return err instanceof Error && err.message.includes("does not exist");
}

async function lookUp(prisma: PrismaClient, id: string): Promise<void> {
  startedLookUps += 1;

  try {
    await prisma.session.findUnique({ where: { token: id } });
  } catch (err) {
    if (!isMissingTable(err)) {
      throw err;
    }
  }
}

export default {
  async fetch(request: Request, env: FixtureEnv): Promise<Response> {
    const url = new URL(request.url);
    const id = url.searchParams.get("id") ?? "none";

    switch (url.pathname) {
      case "/find":
        await lookUp(connect(env), id);
        return new Response("answered");
      case "/find-together": {
        const prisma = connect(env);
        await Promise.all([
          lookUp(prisma, `${id}-1`),
          lookUp(prisma, `${id}-2`),
          lookUp(prisma, `${id}-3`),
        ]);
        return new Response("answered");
      }
      case "/leave": {
        void lookUp(connect(env), id);
        await new Promise((resolve) => realSetTimeout(resolve, LEAVE_AFTER_MS));
        return new Response("left");
      }
      case "/queries":
        return new Response(String(queries));
      case "/started":
        return new Response(String(startedLookUps));
      default:
        return new Response("unknown route", { status: 404 });
    }
  },
};
