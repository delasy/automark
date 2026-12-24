"use client";

import { useConnectedAccounts } from "../../hooks/useConnectedAccounts";
import { AccountSection } from "./AccountSection";
import { ChangePasswordForm } from "./ChangePasswordForm";
import { PasswordFieldsSkeleton } from "./PasswordFieldsSkeleton";
import { SetPasswordForm } from "./SetPasswordForm";

const CHANGE_DESCRIPTION =
  "Use at least 8 characters. Changing it signs out other devices and disconnects your assistants.";
const SET_DESCRIPTION = "Set one to log in with your email.";

export function PasswordSection() {
  const accounts = useConnectedAccounts();

  if (accounts.isPending) {
    return (
      <AccountSection description={CHANGE_DESCRIPTION} title="Password">
        <PasswordFieldsSkeleton />
      </AccountSection>
    );
  }

  const hasPassword = accounts.data?.hasPassword ?? true;

  if (hasPassword) {
    return (
      <AccountSection description={CHANGE_DESCRIPTION} title="Password">
        <ChangePasswordForm />
      </AccountSection>
    );
  }

  return (
    <AccountSection description={SET_DESCRIPTION} title="Set password">
      <SetPasswordForm />
    </AccountSection>
  );
}
