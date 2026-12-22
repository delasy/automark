import type { D1Database } from "@cloudflare/workers-types";
import type { PrismaClient } from "@prisma/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import type { D1Adapter, D1QueryObserver } from "../src/d1-client.js";

const { prismaClientConstructor, prismaD1Constructor, prismaInstance } = await vi.hoisted(
  async () => {
    const { mockDeep } = await import("vitest-mock-extended");

    return {
      prismaClientConstructor: vi.fn(),
      prismaD1Constructor: vi.fn(),
      prismaInstance: mockDeep<PrismaClient>(),
    };
  },
);

vi.mock("@prisma/client", () => ({
  PrismaClient: vi.fn(function (options: unknown) {
    prismaClientConstructor(options);
    return prismaInstance;
  }),
}));

vi.mock("@prisma/adapter-d1", () => ({
  PrismaD1: class {
    public constructor(source: unknown) {
      prismaD1Constructor(source);
    }

    public async connect(): Promise<never> {
      throw new Error("test adapter connected");
    }
  },
}));

const AdapterOptionsSchema = z.object({
  adapter: z.object({
    adapterName: z.string(),
    connect: z.function(),
    provider: z.string(),
  }),
});

type ConnectedAdapter = Awaited<ReturnType<D1Adapter["connect"]>>;
type DriverTransaction = Awaited<ReturnType<ConnectedAdapter["startTransaction"]>>;
type DriverQuery = Parameters<ConnectedAdapter["queryRaw"]>[0];
type DriverResultSet = Awaited<ReturnType<ConnectedAdapter["queryRaw"]>>;

const SELECT_ONE: DriverQuery = { sql: "SELECT 1", args: [], argTypes: [] };
const NO_ROWS: DriverResultSet = { columnNames: [], columnTypes: [], rows: [] };

class TestStatements {
  public readonly query = vi.fn(async (_query: DriverQuery) => NO_ROWS);

  public readonly execute = vi.fn(async (_query: DriverQuery) => 1);
}

class TestTransaction implements DriverTransaction {
  public readonly provider = "sqlite";

  public readonly adapterName = "@prisma/adapter-d1";

  public readonly options = { usePhantomQuery: false };

  public readonly ran = new TestStatements();

  public async queryRaw(query: DriverQuery): Promise<DriverResultSet> {
    return this.ran.query(query);
  }

  public async executeRaw(query: DriverQuery): Promise<number> {
    return this.ran.execute(query);
  }

  public async commit(): Promise<void> {}

  public async rollback(): Promise<void> {}
}

class TestQueryingAdapter implements ConnectedAdapter {
  public readonly provider = "sqlite";

  public readonly adapterName = "@prisma/adapter-d1";

  public readonly ran = new TestStatements();

  public readonly transactions: TestTransaction[] = [];

  public async queryRaw(query: DriverQuery): Promise<DriverResultSet> {
    return this.ran.query(query);
  }

  public async executeRaw(query: DriverQuery): Promise<number> {
    return this.ran.execute(query);
  }

  public async executeScript(_script: string): Promise<void> {}

  public async startTransaction(
    _isolationLevel?: Parameters<ConnectedAdapter["startTransaction"]>[0],
  ): Promise<DriverTransaction> {
    const transaction = new TestTransaction();
    this.transactions.push(transaction);
    return transaction;
  }

  public async dispose(): Promise<void> {}
}

class TestConnectedAdapter implements ConnectedAdapter {
  public readonly provider = "sqlite";

  public readonly adapterName = "@prisma/adapter-d1";

  public async queryRaw(_query: Parameters<ConnectedAdapter["queryRaw"]>[0]): Promise<never> {
    throw new Error("queryRaw is not used by this test");
  }

  public async executeRaw(_query: Parameters<ConnectedAdapter["executeRaw"]>[0]): Promise<number> {
    return 0;
  }

  public async executeScript(_script: string): Promise<void> {}

  public async startTransaction(
    _isolationLevel?: Parameters<ConnectedAdapter["startTransaction"]>[0],
  ): Promise<never> {
    throw new Error("startTransaction is not used by this test");
  }

  public async dispose(): Promise<void> {}
}

class TestD1Adapter implements D1Adapter {
  public constructor(private readonly connected: ConnectedAdapter) {}

  public async connect(): Promise<ConnectedAdapter> {
    return this.connected;
  }
}

class TestD1Database implements D1Database {
  public prepare(): never {
    throw new Error("prepare is not used by this test");
  }

  public async batch(): Promise<never[]> {
    return [];
  }

  public async exec(): Promise<{ count: number; duration: number }> {
    return { count: 0, duration: 0 };
  }

  public withSession(): never {
    throw new Error("withSession is not used by this test");
  }

  public async dump(): Promise<ArrayBuffer> {
    return new ArrayBuffer(0);
  }
}

async function loadClient(): Promise<typeof import("../src/d1-client.js")> {
  vi.resetModules();
  return import("../src/d1-client.js");
}

function lastAdapter(): z.infer<typeof AdapterOptionsSchema>["adapter"] {
  const options = AdapterOptionsSchema.safeParse(prismaClientConstructor.mock.calls.at(-1)?.[0]);
  if (!options.success) {
    throw new Error("PrismaClient was not constructed with a driver adapter");
  }

  return options.data.adapter;
}

beforeEach(() => {
  prismaClientConstructor.mockClear();
  prismaD1Constructor.mockClear();
  prismaInstance.$disconnect.mockClear();
});

describe("createPrismaClient", () => {
  it("builds a driver adapter that connects lazily, so nothing resolves at import", async () => {
    const { createPrismaClient } = await loadClient();

    createPrismaClient();

    expect(lastAdapter()).toMatchObject({ adapterName: "@prisma/adapter-d1", provider: "sqlite" });
    expect(prismaD1Constructor).not.toHaveBeenCalled();
  });

  it("refuses to connect when no entry point registered a source", async () => {
    const { createPrismaClient } = await loadClient();

    createPrismaClient();

    await expect(lastAdapter().connect()).rejects.toThrow("No D1 source registered");
  });

  it("connects through the binding an entry point registered", async () => {
    const { createPrismaClient, useD1Binding } = await loadClient();
    const database = new TestD1Database();

    createPrismaClient();
    useD1Binding(database);

    await expect(lastAdapter().connect()).rejects.toThrow("test adapter connected");
    expect(prismaD1Constructor).toHaveBeenCalledExactlyOnceWith(database);
  });

  it("resolves the source once and reuses the adapter across queries", async () => {
    const { createPrismaClient, useD1Source } = await loadClient();
    const connected = new TestConnectedAdapter();
    const resolve = vi.fn(async () => new TestD1Adapter(connected));

    createPrismaClient();
    useD1Source(resolve);

    const { connect } = lastAdapter();

    await expect(connect()).resolves.toBe(connected);
    await expect(connect()).resolves.toBe(connected);
    expect(resolve).toHaveBeenCalledTimes(1);
  });

  it("drops the cached adapter when a source is registered again", async () => {
    const { createPrismaClient, useD1Source } = await loadClient();
    const firstConnected = new TestConnectedAdapter();
    const secondConnected = new TestConnectedAdapter();
    const first = vi.fn(async () => new TestD1Adapter(firstConnected));
    const second = vi.fn(async () => new TestD1Adapter(secondConnected));

    createPrismaClient();
    useD1Source(first);
    await lastAdapter().connect();
    useD1Source(second);

    await expect(lastAdapter().connect()).resolves.toBe(secondConnected);
    expect(first).toHaveBeenCalledTimes(1);
  });
});

describe("createLazyPrismaClient", () => {
  it("constructs nothing until a property is read", async () => {
    const { createLazyPrismaClient } = await loadClient();

    createLazyPrismaClient();

    expect(prismaClientConstructor).not.toHaveBeenCalled();
  });

  it("constructs the client once and runs its methods with the real client as this", async () => {
    const { createLazyPrismaClient } = await loadClient();
    const lazy = createLazyPrismaClient();

    await lazy.$disconnect();
    await lazy.$disconnect();

    expect(prismaClientConstructor).toHaveBeenCalledTimes(1);
    expect(prismaInstance.$disconnect).toHaveBeenCalledTimes(2);
    expect(prismaInstance.$disconnect.mock.contexts).toHaveLength(2);
    expect(
      prismaInstance.$disconnect.mock.contexts.every((context) => context === prismaInstance),
    ).toBe(true);
  });

  it("hands back non-function values untouched, so model delegates keep their methods", async () => {
    const { createLazyPrismaClient } = await loadClient();
    const userDelegate = { findMany: vi.fn() };
    Object.defineProperty(prismaInstance, "user", { configurable: true, value: userDelegate });

    try {
      const lazy = createLazyPrismaClient();

      expect(lazy.user).toBe(userDelegate);
      expect(prismaClientConstructor).toHaveBeenCalledTimes(1);
    } finally {
      Reflect.deleteProperty(prismaInstance, "user");
    }
  });
});

describe("observeD1Queries", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function connectObserved(observer: D1QueryObserver | null): Promise<TestQueryingAdapter> {
    const { createPrismaClient, observeD1Queries, useD1Source } = await loadClient();
    const driver = new TestQueryingAdapter();

    createPrismaClient();
    useD1Source(async () => new TestD1Adapter(driver));
    observeD1Queries(observer);

    await expect(lastAdapter().connect()).resolves.toBe(driver);
    return driver;
  }

  function firstTransaction(driver: TestQueryingAdapter): TestTransaction {
    const transaction = driver.transactions[0];

    if (transaction === undefined) {
      throw new Error("the driver opened no transaction");
    }

    return transaction;
  }

  it("reports the wall time of each statement run on the connection", async () => {
    const observer = vi.fn<D1QueryObserver>();
    const driver = await connectObserved(observer);
    vi.spyOn(performance, "now")
      .mockReturnValueOnce(100)
      .mockReturnValueOnce(104.5)
      .mockReturnValueOnce(200)
      .mockReturnValueOnce(201.25);

    await expect(driver.queryRaw(SELECT_ONE)).resolves.toBe(NO_ROWS);
    await expect(driver.executeRaw(SELECT_ONE)).resolves.toBe(1);

    expect(observer.mock.calls).toEqual([[4.5], [1.25]]);
    expect(driver.ran.query).toHaveBeenCalledExactlyOnceWith(SELECT_ONE);
    expect(driver.ran.execute).toHaveBeenCalledExactlyOnceWith(SELECT_ONE);
  });

  it("counts every statement a transaction runs, and not opening or committing it", async () => {
    const observer = vi.fn<D1QueryObserver>();
    const driver = await connectObserved(observer);

    const transaction = await driver.startTransaction();
    expect(observer).not.toHaveBeenCalled();

    await expect(transaction.queryRaw(SELECT_ONE)).resolves.toBe(NO_ROWS);
    await expect(transaction.executeRaw(SELECT_ONE)).resolves.toBe(1);
    await transaction.commit();

    expect(observer).toHaveBeenCalledTimes(2);
    expect(firstTransaction(driver).ran.query).toHaveBeenCalledExactlyOnceWith(SELECT_ONE);
    expect(firstTransaction(driver).ran.execute).toHaveBeenCalledExactlyOnceWith(SELECT_ONE);
    expect(driver.ran.query).not.toHaveBeenCalled();
    expect(driver.ran.execute).not.toHaveBeenCalled();
  });

  it("reports a statement that fails and still rejects with its error", async () => {
    const observer = vi.fn<D1QueryObserver>();
    const driver = await connectObserved(observer);
    const failure = new Error("D1_ERROR: no such table: widget");
    driver.ran.query.mockRejectedValueOnce(failure);

    await expect(driver.queryRaw(SELECT_ONE)).rejects.toBe(failure);

    expect(observer).toHaveBeenCalledTimes(1);
  });

  it("counts each statement once when every connect hands back the same driver", async () => {
    const observer = vi.fn<D1QueryObserver>();
    const driver = await connectObserved(observer);

    await expect(lastAdapter().connect()).resolves.toBe(driver);
    await expect(lastAdapter().connect()).resolves.toBe(driver);
    await driver.queryRaw(SELECT_ONE);
    const transaction = await driver.startTransaction();
    await transaction.executeRaw(SELECT_ONE);

    expect(observer).toHaveBeenCalledTimes(2);
    expect(driver.transactions).toHaveLength(1);
  });

  it("runs statements untimed while no observer is registered", async () => {
    const driver = await connectObserved(null);
    const clock = vi.spyOn(performance, "now");

    await expect(driver.queryRaw(SELECT_ONE)).resolves.toBe(NO_ROWS);
    const transaction = await driver.startTransaction();
    await expect(transaction.executeRaw(SELECT_ONE)).resolves.toBe(1);

    expect(clock).not.toHaveBeenCalled();
    expect(driver.ran.query).toHaveBeenCalledExactlyOnceWith(SELECT_ONE);
    expect(firstTransaction(driver).ran.execute).toHaveBeenCalledExactlyOnceWith(SELECT_ONE);
  });

  it("hands back the observer it replaces, so reinstalling it resumes reporting to it", async () => {
    const { createPrismaClient, observeD1Queries, useD1Source } = await loadClient();
    const driver = new TestQueryingAdapter();
    const first = vi.fn<D1QueryObserver>();
    const second = vi.fn<D1QueryObserver>();

    createPrismaClient();
    useD1Source(async () => new TestD1Adapter(driver));
    expect(observeD1Queries(first)).toBeNull();
    await lastAdapter().connect();

    expect(observeD1Queries(second)).toBe(first);
    await driver.queryRaw(SELECT_ONE);
    expect(observeD1Queries(first)).toBe(second);
    await driver.queryRaw(SELECT_ONE);

    expect(second).toHaveBeenCalledTimes(1);
    expect(first).toHaveBeenCalledTimes(1);
  });

  it("stops reporting once the observer is cleared", async () => {
    const { createPrismaClient, observeD1Queries, useD1Source } = await loadClient();
    const driver = new TestQueryingAdapter();
    const observer = vi.fn<D1QueryObserver>();

    createPrismaClient();
    useD1Source(async () => new TestD1Adapter(driver));
    observeD1Queries(observer);
    await lastAdapter().connect();

    await driver.queryRaw(SELECT_ONE);
    observeD1Queries(null);
    await driver.queryRaw(SELECT_ONE);

    expect(observer).toHaveBeenCalledTimes(1);
    expect(driver.ran.query).toHaveBeenCalledTimes(2);
  });
});
