import { describe, expect, it } from "vitest";
import { isBrowserNoiseError } from "../../src/error-tracking/browser.js";

function errorWithStack(message: string, stack: string | undefined): Error {
  const error = new Error(message);
  error.stack = stack;
  return error;
}

function domError(message: string): Error {
  const error = new Error(message);
  error.name = "NotFoundError";
  return error;
}

describe("isBrowserNoiseError", () => {
  it.each([
    "Failed to execute 'removeChild' on 'Node': The node to be removed is not a child of this node.",
    "Failed to execute 'insertBefore' on 'Node': The node before which the new node is to be inserted is not a child of this node.",
  ])("treats the DOM-mutation error %j as noise", (message) => {
    expect(isBrowserNoiseError(domError(message))).toBe(true);
  });

  it("treats the DOM-mutation error thrown as a string as noise", () => {
    expect(
      isBrowserNoiseError("NotFoundError: Failed to execute 'removeChild' on 'Node': gone"),
    ).toBe(true);
  });

  it.each([
    "Script error.",
    "Script error",
    "Javascript error: Script error. on line 0",
    "ResizeObserver loop completed with undelivered notifications.",
  ])("treats the message %j a window error event carries without an error as noise", (message) => {
    expect(isBrowserNoiseError(message)).toBe(true);
  });

  it.each([
    new TypeError("Cannot redefine property: googletag"),
    new ReferenceError("Can't find variable: gmo"),
    new TypeError("undefined is not an object (evaluating 'a.L')"),
    new TypeError('can\'t redefine non-configurable property "solana"'),
    new TypeError("vv().getRestrictions is not a function. (In 'vv().getRestrictions(1,a)')"),
    new ReferenceError("Can't find variable: _AutofillCallbackHandler"),
    new Error("Object Not Found Matching Id:2, MethodName:simulateEvent, ParamCount:1"),
    new Error("Java exception was raised during method invocation"),
    new Error("Error invoking postMessage: Java object is gone"),
  ])("treats the third-party error $message as noise", (error) => {
    expect(isBrowserNoiseError(error)).toBe(true);
  });

  it.each([
    "chrome-extension://abcdef/content.js",
    "moz-extension://1234-5678/inject.js",
    "safari-extension://com.example.ext/script.js",
    "safari-web-extension://ABCD/content.js",
  ])("treats an error thrown from %s as noise", (filename) => {
    const stack = [
      "TypeError: x is undefined",
      `    at inject (${filename}:10:4)`,
      "    at render (https://app.automark.example/_next/static/chunks/app.js:1:1)",
    ].join("\n");

    expect(isBrowserNoiseError(errorWithStack("x is undefined", stack))).toBe(true);
  });

  it("keeps an error of ours that an extension frame only called into", () => {
    const stack = [
      "TypeError: x is undefined",
      "    at render (https://app.automark.example/_next/static/chunks/app.js:1:1)",
      "    at inject (chrome-extension://abcdef/content.js:10:4)",
    ].join("\n");

    expect(isBrowserNoiseError(errorWithStack("x is undefined", stack))).toBe(false);
  });

  it.each([
    { label: "an Error without a stack", error: errorWithStack("boom", undefined) },
    { label: "another NotFoundError", error: domError("No such team") },
    { label: "an unrelated string", error: "Network request failed" },
    {
      label: "an error of ours that only mentions a script error",
      error: "Script error in billing",
    },
    {
      label: "a ResizeObserver error of ours",
      error: new Error("ResizeObserver loop completed in the billing panel"),
    },
    {
      label: "a non-Error object",
      error: { message: "Failed to execute 'removeChild' on 'Node'" },
    },
  ])("keeps $label", ({ error }) => {
    expect(isBrowserNoiseError(error)).toBe(false);
  });
});
