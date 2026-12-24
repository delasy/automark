import type { SignalQuery } from "@huglead/db";
import { VendorError } from "../vendor-error.js";

interface QueryPhrase {
  phrase: string;
  unquoted: string;
}

const DOUBLE_QUOTES = /["\u201C\u201D]/g;

export function contextDevPhrase(spec: SignalQuery["spec"], operation: string): QueryPhrase {
  if (spec.type !== "phrase") {
    throw new VendorError(`context_dev ${operation} takes a phrase, not a ${spec.type}`, {
      provider: "context_dev",
      retryable: false,
      code: "unsupported_query",
    });
  }

  return { phrase: spec.phrase, unquoted: spec.phrase.replace(DOUBLE_QUOTES, "") };
}
