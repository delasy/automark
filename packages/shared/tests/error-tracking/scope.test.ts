import { afterEach, describe, expect, it, vi } from "vitest";
import { createAsyncErrorScopes } from "../../src/error-tracking/async-scope.js";
import { ErrorScope } from "../../src/error-tracking/scope.js";

afterEach(() => {
  vi.useRealTimers();
});

describe("ErrorScope", () => {
  it("sets tags one at a time or together, and deletes a tag set to undefined", () => {
    const scope = new ErrorScope();

    scope.setTag("request_id", "req_1");
    scope.setTags({ cron: "organization-plan-pending-change", organization_id: "organization_1" });
    scope.setTags({ organization_id: undefined });
    scope.setTag("cron", undefined);

    expect(scope.getTags()).toEqual({ request_id: "req_1" });
  });

  it("holds the user id until setUser(null) or setUser(undefined) clears it", () => {
    const scope = new ErrorScope();

    expect(scope.getUserId()).toBeUndefined();
    scope.setUser("user_1");
    expect(scope.getUserId()).toBe("user_1");
    scope.setUser(null);
    expect(scope.getUserId()).toBeUndefined();
    scope.setUser("user_2");
    scope.setUser(undefined);
    expect(scope.getUserId()).toBeUndefined();
  });

  it("stamps each breadcrumb with the time it was added", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-01-02T03:04:05.000Z"));
    const scope = new ErrorScope();

    scope.addBreadcrumb({ category: "http", message: "GET /x", level: "info", data: { ms: 3 } });

    expect(scope.getBreadcrumbs()).toEqual([
      {
        category: "http",
        message: "GET /x",
        level: "info",
        data: { ms: 3 },
        timestamp: "2026-01-02T03:04:05.000Z",
      },
    ]);
  });

  it("keeps only the newest 20 breadcrumbs", () => {
    const scope = new ErrorScope();

    for (let index = 1; index <= 25; index += 1) {
      scope.addBreadcrumb({ message: `step ${index}` });
    }

    expect(scope.getBreadcrumbs().map((crumb) => crumb.message)).toEqual(
      Array.from({ length: 20 }, (_, offset) => `step ${offset + 6}`),
    );
  });

  it("starts a child with the parent's tags, user and breadcrumbs, then keeps the two apart", () => {
    const parent = new ErrorScope();
    parent.setTag("request_id", "req_1");
    parent.setUser("user_1");
    parent.addBreadcrumb({ message: "parent step" });

    const child = new ErrorScope(parent);
    child.setTag("organization_id", "organization_1");
    child.setTag("request_id", undefined);
    child.setUser("user_2");
    child.addBreadcrumb({ message: "child step" });
    parent.setTag("cron", "organization-plan-pending-change");

    expect(child.getTags()).toEqual({ organization_id: "organization_1" });
    expect(child.getUserId()).toBe("user_2");
    expect(child.getBreadcrumbs().map((crumb) => crumb.message)).toEqual([
      "parent step",
      "child step",
    ]);
    expect(parent.getTags()).toEqual({
      request_id: "req_1",
      cron: "organization-plan-pending-change",
    });
    expect(parent.getUserId()).toBe("user_1");
    expect(parent.getBreadcrumbs().map((crumb) => crumb.message)).toEqual(["parent step"]);
  });

  it("hands out a copy of the breadcrumbs that can't change the scope", () => {
    const scope = new ErrorScope();
    scope.addBreadcrumb({ message: "kept" });

    const crumbs = scope.getBreadcrumbs();
    Reflect.apply(Array.prototype.push, crumbs, [{ message: "added", timestamp: "now" }]);

    expect(scope.getBreadcrumbs().map((crumb) => crumb.message)).toEqual(["kept"]);
  });
});

describe("createAsyncErrorScopes", () => {
  it("has no current scope outside run", () => {
    expect(createAsyncErrorScopes().current()).toBeUndefined();
  });

  it("makes the scope it hands the callback current and returns the callback's result", () => {
    const scopes = createAsyncErrorScopes();

    const result = scopes.run((scope) => {
      expect(scopes.current()).toBe(scope);
      return "done";
    });

    expect(result).toBe("done");
    expect(scopes.current()).toBeUndefined();
  });

  it("forks a nested run from the current scope without changing it", () => {
    const scopes = createAsyncErrorScopes();

    scopes.run((outer) => {
      outer.setTag("request_id", "req_1");
      outer.setUser("user_1");

      scopes.run((inner) => {
        expect(inner).not.toBe(outer);
        expect(inner.getTags()).toEqual({ request_id: "req_1" });
        expect(inner.getUserId()).toBe("user_1");
        inner.setTag("cron", "organization-plan-pending-change");
        inner.setUser(null);
      });

      expect(scopes.current()).toBe(outer);
      expect(outer.getTags()).toEqual({ request_id: "req_1" });
      expect(outer.getUserId()).toBe("user_1");
    });
  });

  it("keeps concurrent runs' tags and users apart across interleaved awaits", async () => {
    const scopes = createAsyncErrorScopes();
    const gateA = Promise.withResolvers<void>();
    const gateB = Promise.withResolvers<void>();

    async function handle(requestId: string, userId: string, gate: Promise<void>) {
      return scopes.run(async (scope) => {
        scope.setTag("request_id", requestId);
        await gate;
        scopes.current()?.setUser(userId);
        await Promise.resolve();
        return { tags: scopes.current()?.getTags(), user: scopes.current()?.getUserId() };
      });
    }

    const first = handle("req_a", "user_a", gateA.promise);
    const second = handle("req_b", "user_b", gateB.promise);
    gateB.resolve();
    gateA.resolve();

    await expect(first).resolves.toEqual({ tags: { request_id: "req_a" }, user: "user_a" });
    await expect(second).resolves.toEqual({ tags: { request_id: "req_b" }, user: "user_b" });
  });
});
