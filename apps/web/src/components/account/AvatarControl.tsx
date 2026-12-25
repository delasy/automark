"use client";

import { useRemoveAvatar } from "../../hooks/useRemoveAvatar";
import { useSession } from "../../hooks/useSession";
import { useUploadAvatar } from "../../hooks/useUploadAvatar";
import { FRESH_SESSION } from "../../lib/auth-client";
import { ImageControl } from "../forms/ImageControl";
import { AccountAvatar } from "./AccountAvatar";

interface AvatarControlProps {
  image: string | null | undefined;
  name: string;
}

export function AvatarControl({ image, name }: Readonly<AvatarControlProps>) {
  const { refetch: refetchSession } = useSession();
  const upload = useUploadAvatar();
  const remove = useRemoveAvatar();

  return (
    <ImageControl
      image={image}
      kind="avatar"
      onChanged={() => refetchSession(FRESH_SESSION)}
      remove={remove}
      renderImage={(shown) => (
        <AccountAvatar
          className="size-15 rounded-dialog text-heading-20 sm:size-16"
          image={shown}
          name={name}
        />
      )}
      upload={upload}
    />
  );
}
