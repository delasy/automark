import { describe, expect, it } from "vitest";
import {
  appLayoutMetadata,
  appPageMetadata,
  notFoundPageMetadata,
  notFoundPageTitle,
} from "../../src/lib/app-metadata";

describe("app metadata", () => {
  it("titles signed-in pages with the wordmark as default and suffix", () => {
    expect(appLayoutMetadata.title).toEqual({ default: "huglead", template: "%s · huglead" });
    expect(appPageMetadata.title).toBe("huglead");
  });

  it("gives the not-found page an absolute title naming the brand", () => {
    expect(notFoundPageTitle).toBe("Page not found · Huglead");
    expect(notFoundPageMetadata.title).toEqual({ absolute: "Page not found · Huglead" });
  });
});
