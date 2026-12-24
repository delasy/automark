"use client";

import { Button, Presence, Text } from "@huglead/ui";
import { useState } from "react";
import { StatusDot, type StatusDisplay } from "../StatusDot";
import { AccountSection } from "./AccountSection";
import { ChangeEmailModal } from "./ChangeEmailModal";

const VERIFIED_DISPLAY: StatusDisplay = { label: "Verified", tone: "success" };
const UNVERIFIED_DISPLAY: StatusDisplay = { label: "Unverified", tone: "warning" };

interface EmailSectionProps {
  email: string;
  emailVerified: boolean;
}

export function EmailSection({ email, emailVerified }: Readonly<EmailSectionProps>) {
  const [isModalOpen, setModalOpen] = useState(false);

  return (
    <AccountSection description="Used to sign in and for account notices." title="Email address">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col items-start gap-x-3 gap-y-0.5 sm:flex-row sm:items-center">
          <Text className="min-w-0 text-row/5 font-medium wrap-anywhere">{email}</Text>
          <StatusDot display={emailVerified ? VERIFIED_DISPLAY : UNVERIFIED_DISPLAY} />
        </div>

        <Button color="neutral" onClick={() => setModalOpen(true)} size="sm" variant="outline">
          Change email
        </Button>
      </div>

      <Presence>
        {isModalOpen ? (
          <ChangeEmailModal currentEmail={email} onClose={() => setModalOpen(false)} />
        ) : null}
      </Presence>
    </AccountSection>
  );
}
