// @vitest-environment happy-dom
import fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { claimStaleBuildReload } from "../../src/lib/stale-build-reload";

type ErrorShape = Readonly<{ message: string; name: string }>;

const CHUNK_LOAD_ERROR: ErrorShape = {
  message: "Loading chunk 35 failed.",
  name: "ChunkLoadError",
};
const MISSING_EXPORT_ERROR: ErrorShape = {
  message: "(0 , r.f) is not a function",
  name: "TypeError",
};
const STALE_BUILD_ERRORS: readonly ErrorShape[] = [
  CHUNK_LOAD_ERROR,
  MISSING_EXPORT_ERROR,
  { message: "useOrganizationPlan is not a function", name: "TypeError" },
];
const OTHER_ERRORS: readonly ErrorShape[] = [
  { message: "Something broke on the page", name: "Error" },
  { message: "Cannot read properties of undefined (reading 'id')", name: "TypeError" },
  { message: "(0 , r.f) is not a function", name: "Error" },
  { message: "Request failed", name: "ApiError" },
  { message: "Invalid array length", name: "RangeError" },
];

function toError({ message, name }: ErrorShape): Error {
  const error = new Error(message);
  error.name = name;
  return error;
}

function blockSessionWrites(): void {
  const storage = window.sessionStorage;
  const failingWrites = new Proxy(storage, {
    get: (target, key) =>
      key === "setItem"
        ? () => {
            throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
          }
        : Reflect.get(target, key, target),
  });
  vi.spyOn(window, "sessionStorage", "get").mockReturnValue(failingWrites);
}

beforeEach(() => {
  sessionStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("claimStaleBuildReload", () => {
  it("claims one reload per session, only for a failed chunk or a missing export, however many errors arrive", () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom(...STALE_BUILD_ERRORS, ...OTHER_ERRORS), { maxLength: 8 }),
        (errors) => {
          sessionStorage.clear();

          const claims = errors.filter((error) => claimStaleBuildReload(toError(error))).length;

          expect(claims).toBe(errors.some((error) => STALE_BUILD_ERRORS.includes(error)) ? 1 : 0);
        },
      ),
    );
  });

  it("never claims a reload when the session can't remember that it already did", () => {
    blockSessionWrites();

    expect([
      claimStaleBuildReload(toError(CHUNK_LOAD_ERROR)),
      claimStaleBuildReload(toError(MISSING_EXPORT_ERROR)),
    ]).toEqual([false, false]);
  });
});
