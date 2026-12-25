import type { AvatarPresignResponse } from "@huglead/shared/dtos";
import type { AvatarConfirmBody, AvatarPresignBody } from "@huglead/shared/validators";
import type { ValidAvatarFile } from "./avatar.util";

export async function putToStorage(
  url: string,
  body: Blob,
  contentType: string,
  signal?: AbortSignal,
): Promise<void> {
  const response = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body,
    signal,
  });

  if (!response.ok) {
    throw new Error(`Upload failed with status ${response.status}`);
  }
}

interface ImageUploadSteps {
  confirm: (image: AvatarConfirmBody) => Promise<string | null>;
  presign: (image: AvatarPresignBody) => Promise<AvatarPresignResponse["data"]>;
}

export async function uploadImage(
  { file, mediaType }: ValidAvatarFile,
  { confirm, presign }: Readonly<ImageUploadSteps>,
): Promise<string | null> {
  const { publicUrl, uploadUrl } = await presign({
    filename: file.name,
    mediaType,
    sizeBytes: file.size,
  });

  await putToStorage(uploadUrl, file, mediaType);

  return confirm({ publicUrl });
}
