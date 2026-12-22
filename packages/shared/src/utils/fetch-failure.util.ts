export function isBrowserFetchFailure(error: unknown): boolean {
  if (error instanceof TypeError) {
    return true;
  }

  return error instanceof Error && error.name === "AbortError";
}
