import { parseStackFrames } from "./stack.js";

const BROWSER_EXTENSION_URL_SCHEMES = [
  "chrome-extension://",
  "moz-extension://",
  "safari-extension://",
  "safari-web-extension://",
];

const BROWSER_EXTENSION_DOM_MUTATION_ERRORS = [
  "NotFoundError: Failed to execute 'removeChild' on 'Node'",
  "NotFoundError: Failed to execute 'insertBefore' on 'Node'",
];

const THIRD_PARTY_NOISE_MESSAGES = [
  /^Script error\.?$/,
  /^Javascript error: Script error\.? on line 0$/,
  /^ResizeObserver loop completed with undelivered notifications.$/,
  /^Cannot redefine property: googletag$/,
  /^Can't find variable: gmo$/,
  /^undefined is not an object \(evaluating 'a\.[A-Z]'\)$/,
  /can't redefine non-configurable property "solana"/,
  /vv\(\)\.getRestrictions is not a function/,
  /Can't find variable: _AutofillCallbackHandler/,
  /Object Not Found Matching Id:\d+, MethodName:simulateEvent/,
  /Java exception was raised during method invocation$/,
  /Java object is gone$/,
];

function errorTexts(error: unknown): string[] {
  if (error instanceof Error) {
    return [error.message, `${error.name}: ${error.message}`];
  }

  return typeof error === "string" ? [error] : [];
}

function isNoiseText(text: string): boolean {
  return (
    BROWSER_EXTENSION_DOM_MUTATION_ERRORS.some((pattern) => text.includes(pattern)) ||
    THIRD_PARTY_NOISE_MESSAGES.some((pattern) => pattern.test(text))
  );
}

export function isBrowserNoiseError(error: unknown): boolean {
  if (errorTexts(error).some(isNoiseText)) {
    return true;
  }

  const top = error instanceof Error ? parseStackFrames(error.stack).at(-1) : undefined;

  return (
    top !== undefined &&
    BROWSER_EXTENSION_URL_SCHEMES.some((scheme) => top.filename.startsWith(scheme))
  );
}
