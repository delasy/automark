"use client";

import type { AvatarMediaType } from "@automark/shared/constants";
import { useMutation } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { putToStorage } from "../lib/storage-upload";
import { useApiClient } from "../providers/ApiClientProvider";

export interface UploadAvatarInput {
  file: File;
  mediaType: AvatarMediaType;
}

export function useUploadAvatar() {
  const apiClient = useApiClient();

  return useMutation<string | null, Error, UploadAvatarInput>({
    mutationFn: async ({ file, mediaType }) => {
      const presign = await unwrapJson(
        () =>
          apiClient.api.users.avatar.presign.$post({
            json: { filename: file.name, mediaType, sizeBytes: file.size },
          }),
        "Couldn't prepare the upload",
      );

      await putToStorage(presign.data.uploadUrl, file, mediaType);

      const confirmed = await unwrapJson(
        () => apiClient.api.users.avatar.$post({ json: { publicUrl: presign.data.publicUrl } }),
        "Couldn't save your avatar",
      );

      return confirmed.data.image;
    },
  });
}
