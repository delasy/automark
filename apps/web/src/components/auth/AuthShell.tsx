import type { ReactNode } from "react";
import { CardPageFrame } from "../layouts/CardPageFrame";
import { AuthMotionProvider } from "./AuthMotionProvider";

interface AuthShellProps {
  children: ReactNode;
}

export function AuthShell({ children }: Readonly<AuthShellProps>) {
  return (
    <CardPageFrame>
      <AuthMotionProvider>{children}</AuthMotionProvider>
    </CardPageFrame>
  );
}
