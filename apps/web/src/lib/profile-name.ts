import { ApiError } from "./api-response";
import { updateUser } from "./auth-client";

export const PROFILE_NAME_SAVE_FAILED = "Couldn't update your name.";

export async function saveProfileName(name: string): Promise<string> {
  const { error } = await updateUser({ name });

  if (error) {
    throw new ApiError(error.message ?? PROFILE_NAME_SAVE_FAILED, error.status);
  }

  return name;
}
