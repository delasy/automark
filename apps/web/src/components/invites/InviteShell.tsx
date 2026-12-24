import type { ReactNode } from "react";
import { CardPageFrame } from "../layouts/CardPageFrame";

interface InviteShellProps {
  children: ReactNode;
}

export function InviteShell({ children }: Readonly<InviteShellProps>) {
  return <CardPageFrame className="flex flex-col gap-5">{children}</CardPageFrame>;
}
