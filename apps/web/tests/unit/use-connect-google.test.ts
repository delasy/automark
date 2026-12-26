// @vitest-environment happy-dom
import { act, createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useConnectGoogle } from "../../src/hooks/useConnectGoogle";
import { mount, unmountAll } from "../support/dom";

vi.mock("../../src/lib/auth-client", () => ({
  linkSocial: vi.fn(() => Promise.resolve({ data: null, error: null })),
}));

let google: ReturnType<typeof useConnectGoogle>;

function ConnectGoogle() {
  google = useConnectGoogle();
  return null;
}

function showPage(persisted: boolean): void {
  act(() => {
    window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted }));
  });
}

afterEach(unmountAll);

describe("useConnectGoogle", () => {
  it("can connect again once the browser brings the page back from Google", async () => {
    mount(createElement(ConnectGoogle));

    await act(() => google.connect());
    showPage(false);
    expect(google.isConnecting).toBe(true);

    showPage(true);
    expect(google.isConnecting).toBe(false);
  });
});
