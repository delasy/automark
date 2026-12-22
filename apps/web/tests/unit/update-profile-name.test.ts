import { httpStatus } from "@automark/shared/constants";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../src/lib/api-response";
import { updateUser } from "../../src/lib/auth-client";
import { saveProfileName } from "../../src/lib/profile-name";

vi.mock(import("../../src/lib/auth-client"), () => ({ updateUser: vi.fn() }));

type UpdateUserResult = Awaited<ReturnType<typeof updateUser>>;

function answer(result: Pick<UpdateUserResult, "error">): void {
  vi.mocked(updateUser).mockResolvedValueOnce({ data: null, ...result } as UpdateUserResult);
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("saveProfileName", () => {
  it("resolves with the stored name", async () => {
    answer({ error: null });

    await expect(saveProfileName("Grace")).resolves.toBe("Grace");
    expect(updateUser).toHaveBeenCalledWith({ name: "Grace" });
  });

  it("rejects with the server's message as an ApiError, so the field shows it without reporting it", async () => {
    answer({
      error: {
        message: "Name is too long",
        status: httpStatus.BAD_REQUEST,
        statusText: "Bad Request",
      },
    });

    const refused = saveProfileName("Grace");

    await expect(refused).rejects.toThrow("Name is too long");
    await expect(refused).rejects.toBeInstanceOf(ApiError);
  });

  it("rejects with a message of its own when the server gives none", async () => {
    answer({
      error: { status: httpStatus.INTERNAL_SERVER_ERROR, statusText: "Internal Server Error" },
    });

    await expect(saveProfileName("Grace")).rejects.toThrow(/\S/);
  });
});
