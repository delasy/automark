"use client";

import type { ReactNode } from "react";
import { EmailVerificationGate } from "../auth/EmailVerificationGate";
import { ConnectionMonitor } from "../connection/ConnectionMonitor";

interface ApplicationLayoutProps {
  children: ReactNode;
}

export function ApplicationLayout({ children }: Readonly<ApplicationLayoutProps>) {
  return (
    <>
      <ConnectionMonitor />
      <EmailVerificationGate>
        <div className="flex h-full flex-col">{children}</div>
      </EmailVerificationGate>
    </>
  );
}
