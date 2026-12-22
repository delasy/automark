import { describe, expect, it } from "vitest";
import { formatBytes } from "../../src/utils/bytes.util.js";

describe("formatBytes", () => {
  it("formats zero bytes", () => {
    expect(formatBytes(0)).toBe("0 B");
  });

  it("formats sub-kilobyte values in bytes", () => {
    expect(formatBytes(512)).toBe("512 B");
  });

  it("formats values just below a kilobyte in bytes", () => {
    expect(formatBytes(1023)).toBe("1023 B");
  });

  it("formats exactly one kilobyte with one decimal", () => {
    expect(formatBytes(1024)).toBe("1.0 KB");
  });

  it("keeps one decimal for fractional kilobytes", () => {
    expect(formatBytes(1536)).toBe("1.5 KB");
  });

  it("drops the decimal once the value reaches ten units", () => {
    expect(formatBytes(10 * 1024)).toBe("10 KB");
  });

  it("formats megabytes", () => {
    expect(formatBytes(1024 * 1024)).toBe("1.0 MB");
  });

  it("formats gigabytes", () => {
    expect(formatBytes(1024 * 1024 * 1024)).toBe("1.0 GB");
  });

  it("caps the unit at gigabytes for very large values", () => {
    expect(formatBytes(2 * 1024 ** 4)).toBe("2048 GB");
  });
});
