"use client";

import { Button, Presence, Text } from "@automark/ui";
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
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <Text className="flex min-w-0 items-center gap-x-2">
          <span className="min-w-0 wrap-anywhere">{email}</span>
          <StatusDot display={emailVerified ? VERIFIED_DISPLAY : UNVERIFIED_DISPLAY} />
        </Text>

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
