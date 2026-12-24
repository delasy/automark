import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copyText } from "../../src/lib/clipboard";
import { reportError } from "../../src/lib/error-reporting";

vi.mock("../../src/lib/error-reporting");

const TEXT = "https://api.huglead.com/mcp";

const writeText = vi.fn<(text: string) => Promise<void>>();

describe("copyText", () => {
  beforeEach(() => {
    vi.stubGlobal("navigator", { clipboard: { writeText } });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  it("writes exactly the text and says it was copied", async () => {
    writeText.mockResolvedValueOnce();

    await expect(copyText(TEXT)).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledExactlyOnceWith(TEXT);
  });

  it("answers false without a report when the browser refuses", async () => {
    writeText.mockRejectedValueOnce(
      new DOMException("Write permission denied.", "NotAllowedError"),
    );

    await expect(copyText(TEXT)).resolves.toBe(false);
    expect(reportError).not.toHaveBeenCalled();
  });

  it("answers false when the page has no clipboard, as outside a secure context", async () => {
    vi.stubGlobal("navigator", {});

    await expect(copyText(TEXT)).resolves.toBe(false);
  });

  it("answers false and reports any other failure", async () => {
    const failure = new Error("clipboard process crashed");
    writeText.mockRejectedValueOnce(failure);

    await expect(copyText(TEXT)).resolves.toBe(false);
    expect(reportError).toHaveBeenCalledExactlyOnceWith(failure);
  });
});
