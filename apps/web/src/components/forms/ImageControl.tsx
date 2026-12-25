"use client";

import { ArrowUpTrayIcon, TrashIcon } from "@heroicons/react/24/outline";
import { Button, Text } from "@huglead/ui";
import type { UseMutationResult } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { ApiError, getErrorMessage } from "../../lib/api-response";
import {
  avatarAcceptAttribute,
  isAvatarValidationError,
  validateAvatarFile,
  type ValidAvatarFile,
} from "../../lib/avatar.util";

type ImageKind = "avatar" | "logo";

interface ImageMessages {
  removed: string;
  removeFailed: string;
  updated: string;
  uploadFailed: string;
}

const MESSAGES: Readonly<Record<ImageKind, ImageMessages>> = {
  avatar: {
    removed: "Avatar removed",
    removeFailed: "Couldn't remove your avatar",
    updated: "Avatar updated",
    uploadFailed: "Couldn't upload your avatar",
  },
  logo: {
    removed: "Logo removed",
    removeFailed: "Couldn't remove the logo",
    updated: "Logo updated",
    uploadFailed: "Couldn't upload the logo",
  },
};

interface ImageControlProps {
  image: string | null | undefined;
  kind: ImageKind;
  onChanged?: () => Promise<void>;
  remove: UseMutationResult<void, Error, void>;
  renderImage: (image: string | null | undefined) => ReactNode;
  upload: UseMutationResult<string | null, Error, ValidAvatarFile>;
}

export function ImageControl({
  image,
  kind,
  onChanged,
  remove,
  renderImage,
  upload,
}: Readonly<ImageControlProps>) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const messages = MESSAGES[kind];
  const isBusy = upload.isPending || remove.isPending;

  useEffect(() => {
    if (previewUrl === null) {
      return;
    }

    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const handlePick = () => {
    inputRef.current?.click();
  };

  const uploadPicked = async (picked: ValidAvatarFile) => {
    setPreviewUrl(URL.createObjectURL(picked.file));

    try {
      await upload.mutateAsync(picked);
    } catch (err) {
      setPreviewUrl(null);
      toast.error(
        err instanceof ApiError
          ? getErrorMessage(err, messages.uploadFailed)
          : messages.uploadFailed,
      );
      return;
    }

    await onChanged?.();
    setPreviewUrl(null);
    toast.success(messages.updated);
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (file === undefined) {
      return;
    }

    const result = validateAvatarFile(file);

    if (isAvatarValidationError(result)) {
      toast.error(result.reason);
      return;
    }

    void uploadPicked(result);
  };

  const handleRemove = async () => {
    try {
      await remove.mutateAsync();
    } catch (err) {
      toast.error(getErrorMessage(err, messages.removeFailed));
      return;
    }

    await onChanged?.();
    toast.success(messages.removed);
  };

  return (
    <div className="flex items-center gap-3.5 sm:gap-4.5">
      {renderImage(previewUrl ?? image)}

      <div className="flex min-w-0 flex-col gap-1.5 sm:gap-1.75">
        <div className="flex items-center gap-1 sm:gap-1.5">
          <Button
            color="neutral"
            disabled={isBusy}
            onClick={handlePick}
            size="sm"
            variant="outline"
          >
            <ArrowUpTrayIcon aria-hidden="true" />
            {upload.isPending ? "Uploading…" : "Upload"}
          </Button>

          {image ? (
            <Button
              color="neutral"
              disabled={isBusy}
              onClick={() => void handleRemove()}
              size="sm"
              variant="plain"
            >
              <TrashIcon aria-hidden="true" />
              {remove.isPending ? "Removing…" : "Remove"}
            </Button>
          ) : null}
        </div>

        <Text className="text-dense/5 text-fg-muted sm:text-label/5">
          PNG, JPG, or WEBP, up to 5 MB.
        </Text>

        <input
          accept={avatarAcceptAttribute}
          className="hidden"
          onChange={handleFileChange}
          ref={inputRef}
          type="file"
        />
      </div>
    </div>
  );
}
