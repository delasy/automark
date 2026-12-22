import { once } from "@automark/async-utils";
import type { D1Database } from "@cloudflare/workers-types";
import { PrismaD1 } from "@prisma/adapter-d1";
import { PrismaClient } from "@prisma/client";

export type D1Adapter = Pick<PrismaD1, "connect">;

type D1Driver = Awaited<ReturnType<D1Adapter["connect"]>>;
type D1Queryable = Pick<D1Driver, "executeRaw" | "queryRaw">;

export type D1QueryObserver = (durationMs: number) => void;

let source: (() => Promise<D1Adapter>) | null = null;
let queryObserver: D1QueryObserver | null = null;

export function observeD1Queries(observer: D1QueryObserver | null): D1QueryObserver | null {
  const previous = queryObserver;
  queryObserver = observer;
  return previous;
}

async function instrumented<T>(run: () => Promise<T>): Promise<T> {
  const observer = queryObserver;

  if (observer === null) {
    return run();
  }

  const startedAt = performance.now();

  try {
    return await run();
  } finally {
    observer(performance.now() - startedAt);
  }
}

const instrumentedDrivers = new WeakSet<D1Driver>();

function instrumentQueryable(queryable: D1Queryable): void {
  const queryRaw = queryable.queryRaw.bind(queryable);
  const executeRaw = queryable.executeRaw.bind(queryable);

  queryable.queryRaw = async (query) => instrumented(() => queryRaw(query));
  queryable.executeRaw = async (query) => instrumented(() => executeRaw(query));
}

function instrumentDriver(driver: D1Driver): D1Driver {
  if (instrumentedDrivers.has(driver)) {
    return driver;
  }

  const startTransaction = driver.startTransaction.bind(driver);

  driver.startTransaction = async (isolationLevel) => {
    const transaction = await startTransaction(isolationLevel);
    instrumentQueryable(transaction);
    return transaction;
  };

  instrumentQueryable(driver);
  instrumentedDrivers.add(driver);
  return driver;
}

function memoizedAdapter(): () => Promise<D1Adapter> {
  return once(async () => {
    if (source === null) {
      throw new Error("No D1 source registered: call useD1Binding or import @automark/db/node");
    }

    return source();
  });
}

let adapter = memoizedAdapter();

export function useD1Source(resolve: () => Promise<D1Adapter>): void {
  source = resolve;
  adapter = memoizedAdapter();
}

export function useD1Binding(database: D1Database): void {
  useD1Source(async () => new PrismaD1(database));
}

export function createPrismaClient(): PrismaClient {
  return new PrismaClient({
    adapter: {
      provider: "sqlite",
      adapterName: "@prisma/adapter-d1",
      connect: async () => {
        return instrumentDriver(await (await adapter()).connect());
      },
    },
  });
}

export function createLazyPrismaClient(): PrismaClient {
  let client: PrismaClient | null = null;

  const resolve = (): PrismaClient => {
    client ??= createPrismaClient();
    return client;
  };

  const handler: ProxyHandler<PrismaClient> = {
    get: (_target, property) => {
      const real = resolve();
      const value: unknown = Reflect.get(real, property, real);

      if (typeof value !== "function") {
        return value;
      }

      const bound: unknown = value.bind(real);
      return bound;
    },
  };

  return new Proxy({} as PrismaClient, handler);
}
