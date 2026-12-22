// @vitest-environment happy-dom
import fc from "fast-check";
import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it } from "vitest";
import {
  SIDEBAR_COLLAPSED_ATTRIBUTE,
  sidebarCollapsedScript,
} from "../../src/lib/sidebar-collapsed";
import { storageKeys } from "../../src/lib/storage-keys";

const savedFlag = fc.option(fc.oneof(fc.constantFrom("true", "false", ""), fc.string()), {
  nil: null,
});

function paintedCollapsed(): boolean {
  return document.documentElement.hasAttribute(SIDEBAR_COLLAPSED_ATTRIBUTE);
}

function runScript(context: object): void {
  document.documentElement.removeAttribute(SIDEBAR_COLLAPSED_ATTRIBUTE);
  runInNewContext(sidebarCollapsedScript, context);
}

afterEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute(SIDEBAR_COLLAPSED_ATTRIBUTE);
});

describe("the pre-paint sidebar script", () => {
  it("marks <html> collapsed exactly when the saved sidebar state is collapsed", () => {
    fc.assert(
      fc.property(savedFlag, (saved) => {
        localStorage.clear();

        if (saved !== null) {
          localStorage.setItem(storageKeys.sidebarCollapsed, saved);
        }

        runScript({ document, localStorage });

        expect(paintedCollapsed()).toBe(saved === "true");
      }),
    );
  });

  it("leaves the sidebar open and throws nothing when the browser blocks storage", () => {
    const blockedStorage = {
      document,
      get localStorage(): Storage {
        throw new DOMException("The operation is insecure.", "SecurityError");
      },
    };

    expect(() => runScript(blockedStorage)).not.toThrow();
    expect(paintedCollapsed()).toBe(false);
  });
});
