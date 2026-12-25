"use client";

import { useMutation } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import type { ValidAvatarFile } from "../lib/avatar.util";
import { uploadImage } from "../lib/storage-upload";
import { useApiClient } from "../providers/ApiClientProvider";

export function useUploadAvatar() {
  const { avatar } = useApiClient().api.users;

  return useMutation<string | null, Error, ValidAvatarFile>({
    mutationFn: (image) =>
      uploadImage(image, {
        confirm: async (json) => {
          const { data } = await unwrapJson(
            () => avatar.$post({ json }),
            "Couldn't save your avatar",
          );

          return data.image;
        },
        presign: async (json) => {
          const { data } = await unwrapJson(
            () => avatar.presign.$post({ json }),
            "Couldn't prepare the upload",
          );

          return data;
        },
      }),
  });
}
