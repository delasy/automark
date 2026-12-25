"use client";

import { useMutation } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import type { ValidAvatarFile } from "../lib/avatar.util";
import { uploadImage } from "../lib/storage-upload";
import { useApiClient } from "../providers/ApiClientProvider";
import { useCacheOrganizationChanges } from "./useOrganizations";

export function useUploadOrganizationLogo(organizationId: string) {
  const { logo } = useApiClient().api.organizations[":organizationId"];
  const cacheChanges = useCacheOrganizationChanges();
  const param = { organizationId };

  return useMutation<string | null, Error, ValidAvatarFile>({
    mutationFn: (image) =>
      uploadImage(image, {
        confirm: async (json) => {
          const { data } = await unwrapJson(
            () => logo.$post({ json, param }),
            "Couldn't save the logo",
          );

          return data.logoUrl;
        },
        presign: async (json) => {
          const { data } = await unwrapJson(
            () => logo.presign.$post({ json, param }),
            "Couldn't prepare the upload",
          );

          return data;
        },
      }),
    onSuccess: (logoUrl) => cacheChanges(organizationId, { logoUrl }),
  });
}
