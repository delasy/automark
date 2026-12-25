// @vitest-environment happy-dom
import { httpStatus } from "@huglead/shared/constants";
import {
  QueryClient,
  QueryClientProvider,
  useMutation,
  type UseMutationOptions,
} from "@tanstack/react-query";
import { act, createElement, type ReactNode } from "react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ImageControl } from "../../src/components/forms/ImageControl";
import { ApiError } from "../../src/lib/api-response";
import type { ValidAvatarFile } from "../../src/lib/avatar.util";
import { uploadImage } from "../../src/lib/storage-upload";
import { mount, unmountAll } from "../support/dom";

type Upload = NonNullable<UseMutationOptions<string | null, Error, ValidAvatarFile>["mutationFn"]>;
type Remove = () => Promise<void>;

interface LogoProps {
  removeLogo: Remove;
  uploadLogo: Upload;
}

const LOGO_URL = "https://cdn.example/logos/1.png";

const toastError = vi.spyOn(toast, "error");
const toastSuccess = vi.spyOn(toast, "success");

function Logo({ removeLogo, uploadLogo }: Readonly<LogoProps>): ReactNode {
  const remove = useMutation<void, Error, void>({ mutationFn: removeLogo });
  const upload = useMutation<string | null, Error, ValidAvatarFile>({ mutationFn: uploadLogo });

  return createElement(ImageControl, {
    image: LOGO_URL,
    kind: "logo",
    remove,
    renderImage: (shown) => createElement("output", null, shown),
    upload,
  });
}

function openLogo(changes: Partial<LogoProps>): void {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const logo = createElement(Logo, {
    removeLogo: () => Promise.resolve(),
    uploadLogo: () => Promise.resolve(LOGO_URL),
    ...changes,
  });

  mount(createElement(QueryClientProvider, { children: logo, client }));
}

function shownImage(): string | null | undefined {
  return document.querySelector("output")?.textContent;
}

function settle(): Promise<void> {
  return act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 5));
  });
}

async function pickLogo(): Promise<void> {
  const input = document.querySelector<HTMLInputElement>("input[type=file]");
  const file = new File(["logo"], "logo.png", { type: "image/png" });

  act(() => {
    if (input !== null) {
      Object.defineProperty(input, "files", { configurable: true, value: [file] });
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }
  });
  await settle();
}

async function pressRemove(): Promise<void> {
  act(() =>
    [...document.querySelectorAll("button")].find((b) => b.textContent === "Remove")?.click(),
  );
  await settle();
}

beforeEach(() => {
  toastError.mockClear();
  toastSuccess.mockClear();
});

afterEach(() => {
  unmountAll();
  vi.unstubAllGlobals();
});

describe("ImageControl", () => {
  it("shows the picked image while it uploads, then says it is saved", async () => {
    let finish: (logoUrl: string) => void = () => undefined;
    openLogo({ uploadLogo: () => new Promise((resolve) => (finish = resolve)) });

    await pickLogo();
    expect(shownImage()).toMatch(/^blob:/u);

    finish(LOGO_URL);
    await settle();
    expect(shownImage()).toBe(LOGO_URL);
    expect(toastSuccess).toHaveBeenCalledExactlyOnceWith("Logo updated");
  });

  it("reports a failed upload also after the user left the page", async () => {
    let fail: (error: Error) => void = () => undefined;
    openLogo({ uploadLogo: () => new Promise((_resolve, reject) => (fail = reject)) });
    await pickLogo();

    unmountAll();
    fail(new ApiError("Couldn't save the logo", httpStatus.INTERNAL_SERVER_ERROR));
    await settle();

    expect(toastError).toHaveBeenCalledExactlyOnceWith("Couldn't save the logo");
  });

  it("reports a failed removal also after the user left the page", async () => {
    let fail: (error: Error) => void = () => undefined;
    openLogo({ removeLogo: () => new Promise((_resolve, reject) => (fail = reject)) });
    await pressRemove();

    unmountAll();
    fail(new ApiError("Couldn't remove the logo", httpStatus.INTERNAL_SERVER_ERROR));
    await settle();

    expect(toastError).toHaveBeenCalledExactlyOnceWith("Couldn't remove the logo");
  });

  it("says in plain words that the storage refused the image, and shows the old one again", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: httpStatus.FORBIDDEN })),
    );
    openLogo({
      uploadLogo: (image) =>
        uploadImage(image, {
          confirm: () => Promise.resolve(LOGO_URL),
          presign: () =>
            Promise.resolve({ publicUrl: LOGO_URL, uploadUrl: "https://upload.example/1.png" }),
        }),
    });

    await pickLogo();

    expect(toastError).toHaveBeenCalledExactlyOnceWith("Couldn't upload the logo");
    expect(shownImage()).toBe(LOGO_URL);
  });
});
