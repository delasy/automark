import { describe, expect, it } from "vitest";
import {
  appLayoutMetadata,
  appPageMetadata,
  notFoundPageMetadata,
  notFoundPageTitle,
} from "../../src/lib/app-metadata";

describe("app metadata", () => {
  it("titles signed-in pages with the wordmark as default and suffix", () => {
    expect(appLayoutMetadata.title).toEqual({ default: "automark", template: "%s · automark" });
    expect(appPageMetadata.title).toBe("automark");
  });

  it("gives the not-found page an absolute title naming the brand", () => {
    expect(notFoundPageTitle).toBe("Page not found · Automark");
    expect(notFoundPageMetadata.title).toEqual({ absolute: "Page not found · Automark" });
  });
});
