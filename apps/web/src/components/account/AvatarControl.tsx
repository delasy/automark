"use client";

import { Button, Text } from "@automark/ui";
import { ArrowUpTrayIcon, TrashIcon } from "@heroicons/react/24/outline";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useRemoveAvatar } from "../../hooks/useRemoveAvatar";
import { useSession } from "../../hooks/useSession";
import { useUploadAvatar } from "../../hooks/useUploadAvatar";
import { getErrorMessage } from "../../lib/api-response";
import { FRESH_SESSION } from "../../lib/auth-client";
import {
  avatarAcceptAttribute,
  isAvatarValidationError,
  validateAvatarFile,
} from "../../lib/avatar.util";
import { AccountAvatar } from "./AccountAvatar";

interface AvatarControlProps {
  image: string | null | undefined;
  name: string;
}

export function AvatarControl({ image, name }: Readonly<AvatarControlProps>) {
  const { refetch: refetchSession } = useSession();
  const inputRef = useRef<HTMLInputElement>(null);
  const upload = useUploadAvatar();
  const remove = useRemoveAvatar();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (previewUrl === null) {
      return;
    }

    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const isBusy = upload.isPending || remove.isPending;
  const displayedImage = previewUrl ?? image;

  const handlePick = () => {
    inputRef.current?.click();
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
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

    const objectUrl = URL.createObjectURL(result.file);
    setPreviewUrl(objectUrl);

    upload.mutate(
      { file: result.file, mediaType: result.mediaType },
      {
        onError: (err) => {
          setPreviewUrl(null);
          toast.error(getErrorMessage(err, "Couldn't upload your avatar"));
        },
        onSuccess: async () => {
          await refetchSession(FRESH_SESSION);
          setPreviewUrl(null);
          toast.success("Avatar updated");
        },
      },
    );
  };

  const handleRemove = () => {
    remove.mutate(undefined, {
      onError: (err) => {
        toast.error(getErrorMessage(err, "Couldn't remove your avatar"));
      },
      onSuccess: async () => {
        await refetchSession(FRESH_SESSION);
        toast.success("Avatar removed");
      },
    });
  };

  return (
    <div className="flex items-center gap-4">
      <AccountAvatar className="size-14 text-lg" image={displayedImage} name={name} />

      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <Button
            color="neutral"
            disabled={isBusy}
            onClick={handlePick}
            size="sm"
            variant="outline"
          >
            <ArrowUpTrayIcon aria-hidden="true" className="size-4" />
            {upload.isPending ? "Uploading..." : "Upload"}
          </Button>

          {image ? (
            <Button
              color="neutral"
              disabled={isBusy}
              onClick={handleRemove}
              size="sm"
              variant="plain"
            >
              <TrashIcon aria-hidden="true" className="size-4" />
              {remove.isPending ? "Removing..." : "Remove"}
            </Button>
          ) : null}
        </div>

        <Text className="text-xs text-fg-muted">PNG, JPG, or WEBP, up to 5 MB.</Text>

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
