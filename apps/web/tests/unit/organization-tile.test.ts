// @vitest-environment happy-dom
import { cdnOrigins } from "@huglead/shared/constants";
import { act, createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { OrganizationTile } from "../../src/components/OrganizationTile";
import { mount, unmountAll } from "../support/dom";

const LOGO_URL = `${cdnOrigins[0]}/logos/acme/1.png`;

function openTile(logoUrl: string | null): HTMLElement {
  return mount(createElement(OrganizationTile, { logoUrl, name: "acme inc" }));
}

afterEach(unmountAll);

describe("OrganizationTile", () => {
  it("shows the logo, and the first letter once the logo fails to load", () => {
    const tile = openTile(LOGO_URL);
    const image = tile.querySelector("img");

    expect(image?.getAttribute("src")).toBe(LOGO_URL);
    expect(tile.textContent).toBe("");

    act(() => {
      image?.dispatchEvent(new Event("error"));
    });

    expect(tile.querySelector("img")).toBeNull();
    expect(tile.textContent).toBe("A");
  });

  it("shows the first letter without a logo", () => {
    expect(openTile(null).textContent).toBe("A");
  });
});
