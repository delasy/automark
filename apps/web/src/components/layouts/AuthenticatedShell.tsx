import type { ReactNode } from "react";
import { ClientSessionGuard } from "../../providers/ClientSessionGuard";
import { ApplicationLayout } from "./ApplicationLayout";

interface AuthenticatedShellProps {
  children: ReactNode;
}

export function AuthenticatedShell({ children }: Readonly<AuthenticatedShellProps>) {
  return (
    <ClientSessionGuard>
      <ApplicationLayout>{children}</ApplicationLayout>
    </ClientSessionGuard>
  );
}
