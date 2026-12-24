import { describe, expect, it } from "vitest";
import {
  appLayoutMetadata,
  appPageMetadata,
  notFoundPageMetadata,
  notFoundPageTitle,
} from "../../src/lib/app-metadata";

describe("app metadata", () => {
  it("titles signed-in pages with the brand name as default and suffix", () => {
    expect(appLayoutMetadata.title).toEqual({ default: "Huglead", template: "%s · Huglead" });
    expect(appPageMetadata.title).toBe("Huglead");
  });

  it("gives the not-found page an absolute title naming the brand", () => {
    expect(notFoundPageTitle).toBe("Page not found · Huglead");
    expect(notFoundPageMetadata.title).toEqual({ absolute: "Page not found · Huglead" });
  });
});
