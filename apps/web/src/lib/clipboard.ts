import { reportError } from "./error-reporting";

const CLIPBOARD_REFUSED_ERROR = "NotAllowedError";

function isClipboardRefusal(err: unknown): boolean {
  return err instanceof DOMException && err.name === CLIPBOARD_REFUSED_ERROR;
}

/**
 * Resolves to whether the text reached the clipboard. A browser refuses by rejecting with
 * `NotAllowedError`, or by having no `navigator.clipboard` outside a secure context.
 */
export async function copyText(text: string): Promise<boolean> {
  if (!("clipboard" in navigator)) {
    return false;
  }

  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (err) {
    if (!isClipboardRefusal(err)) {
      reportError(err);
    }

    return false;
  }
}
