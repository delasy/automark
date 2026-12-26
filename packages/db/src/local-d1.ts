import type { D1Database } from "@cloudflare/workers-types";
import * as z from "zod";

const STATEMENT_WORKER = `
  export default {
    async fetch(request, { DB }) {
      const { method, params, sql } = await request.json();

      try {
        const statement = DB.prepare(sql).bind(...params);
        const result =
          method === "raw" ? await statement.raw({ columnNames: true }) : await statement.run();
        return Response.json({ result });
      } catch (error) {
        return Response.json({ error: error.message });
      }
    },
  };
`;

const AnswerSchema = z.union([z.object({ error: z.string() }), z.object({ result: z.unknown() })]);

interface LocalD1Options {
  databaseId: string;
  persistPath: string;
}

export interface LocalD1 {
  database: D1Database;
  dispose: () => Promise<void>;
}

export async function openLocalD1({ databaseId, persistPath }: LocalD1Options): Promise<LocalD1> {
  const { Miniflare } = await import("miniflare");

  const miniflare = new Miniflare({
    resourcePersistencePath: persistPath,
    workers: [
      {
        config: {
          name: "local-d1",
          compatibilityDate: "2026-08-04",
          env: { DB: { type: "d1", id: databaseId } },
          manifest: {
            mainModule: "index.mjs",
            modulesRoot: "/",
            modules: { "index.mjs": { type: "esm", contents: STATEMENT_WORKER } },
          },
        },
      },
    ],
  });

  const send = async (method: "raw" | "run", sql: string, params: unknown[]): Promise<unknown> => {
    const response = await miniflare.dispatchFetch("http://local-d1", {
      method: "POST",
      body: JSON.stringify({ method, params, sql }),
    });
    const answer = AnswerSchema.parse(await response.json());

    if ("error" in answer) {
      throw new Error(answer.error);
    }

    return answer.result;
  };

  const prepare = (sql: string) => ({
    bind: (...params: unknown[]) => ({
      raw: () => send("raw", sql, params),
      run: () => send("run", sql, params),
    }),
  });

  const database = new Proxy(await miniflare.getD1Database("DB"), {
    get: (target, property) =>
      property === "prepare" ? prepare : Reflect.get(target, property, target),
  });

  return { database, dispose: () => miniflare.dispose() };
}
