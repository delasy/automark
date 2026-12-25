// @vitest-environment happy-dom
import { environmentManager, MutationObserver, onlineManager } from "@tanstack/react-query";
import { afterEach, describe, expect, it } from "vitest";
import { getQueryClient } from "../../src/lib/react-query";

const RUNS_ON_SERVER = environmentManager.isServer();

afterEach(() => {
  onlineManager.setOnline(true);
  environmentManager.setIsServer(() => RUNS_ON_SERVER);
});

describe("getQueryClient", () => {
  it("shares one client, and so one cache, across a browser session", () => {
    expect(getQueryClient()).toBe(getQueryClient());
  });

  it("gives each server render a client of its own, so no request sees another's data", () => {
    environmentManager.setIsServer(() => true);

    const first = getQueryClient();
    first.setQueryData(["organizations"], ["from the first request"]);

    expect(getQueryClient().getQueryData(["organizations"])).toBeUndefined();
  });
});

describe("query client mutations", () => {
  it("runs a mutation started offline, fails it, and never replays it on reconnect", async () => {
    onlineManager.setOnline(false);
    let attempts = 0;
    const observer = new MutationObserver(getQueryClient(), {
      mutationFn: () => {
        attempts += 1;
        return Promise.reject(new TypeError("Failed to fetch"));
      },
    });

    await expect(observer.mutate()).rejects.toThrow("Failed to fetch");
    expect(observer.getCurrentResult().status).toBe("error");
    expect(observer.getCurrentResult().isPaused).toBe(false);

    onlineManager.setOnline(true);
    await Promise.resolve();

    expect(attempts).toBe(1);
  });
});
