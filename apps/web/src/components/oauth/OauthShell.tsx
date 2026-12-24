import type { ReactNode } from "react";
import { InviteShell } from "../invites/InviteShell";

interface OauthShellProps {
  children: ReactNode;
}

export function OauthShell({ children }: Readonly<OauthShellProps>) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <InviteShell>{children}</InviteShell>
    </div>
  );
}
