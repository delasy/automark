"use client";

import { useInvitePreview } from "../../hooks/useInvitePreview";
import { useSession } from "../../hooks/useSession";
import { InviteAcceptView } from "./InviteAcceptView";
import { InviteNotFound } from "./InviteNotFound";
import { InviteSkeleton } from "./InviteSkeleton";

interface AcceptInvitePageProps {
  token: string;
}

export function AcceptInvitePage({ token }: Readonly<AcceptInvitePageProps>) {
  const session = useSession();
  const preview = useInvitePreview(token);

  if (preview.isPending || session.isPending) {
    return <InviteSkeleton />;
  }

  if (preview.isError || preview.data === undefined) {
    return <InviteNotFound />;
  }

  return (
    <InviteAcceptView
      invite={preview.data}
      sessionUser={session.data?.user ?? null}
      token={token}
    />
  );
}
