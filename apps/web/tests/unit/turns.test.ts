import { describe, expect, it } from "vitest";
import { inTurn } from "../../src/lib/turns";

function deferred() {
  const { promise, reject, resolve } = Promise.withResolvers<void>();
  return { promise, reject, resolve };
}

describe("inTurn", () => {
  it("runs one scope in order, also after a failure, and other scopes beside it", async () => {
    const started: string[] = [];
    const first = deferred();
    const run =
      (name: string, work: Promise<void> = Promise.resolve()) =>
      () => {
        started.push(name);
        return work;
      };

    const failing = inTurn("product", run("first", first.promise));
    const next = inTurn("product", run("second"));
    await inTurn("name", run("other scope"));
    expect(started).toEqual(["first", "other scope"]);

    first.reject(new Error("Failed to fetch"));
    await expect(failing).rejects.toThrow("Failed to fetch");
    await next;
    expect(started).toEqual(["first", "other scope", "second"]);
  });
});
