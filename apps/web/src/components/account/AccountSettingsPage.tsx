"use client";

import { routes } from "@huglead/shared/constants";
import { Suspense } from "react";
import { useSession } from "../../hooks/useSession";
import { emailChangeLinkErrorMessages } from "../../lib/email-change-link-errors";
import { AuthErrorToast } from "../auth/AuthErrorToast";
import { AppPage } from "../shell/AppPage";
import { ConnectedAccountsSection } from "./ConnectedAccountsSection";
import { EmailChangedToast } from "./EmailChangedToast";
import { EmailSection } from "./EmailSection";
import { PasswordSection } from "./PasswordSection";
import { ProfileSection } from "./ProfileSection";
import { SectionPanel } from "./SectionPanel";

const ACCOUNT_ERROR_MESSAGES = {
  ...emailChangeLinkErrorMessages,
  account_already_linked_to_different_user:
    "This Google account is already connected to another user.",
};

const ACCOUNT_ERROR_FALLBACK = "Something went wrong. Try again.";

export function AccountSettingsPage() {
  const session = useSession();
  const user = session.data?.user;

  return (
    <AppPage capped title="Account settings">
      <Suspense fallback={null}>
        <EmailChangedToast />
        <AuthErrorToast
          fallback={ACCOUNT_ERROR_FALLBACK}
          messages={ACCOUNT_ERROR_MESSAGES}
          redirectTo={routes.account}
        />
      </Suspense>

      {user !== undefined ? (
        <SectionPanel>
          <ProfileSection image={user.image} key={`profile-${user.image ?? ""}`} name={user.name} />

          <EmailSection
            email={user.email}
            emailVerified={user.emailVerified}
            key={`email-${user.email}-${String(user.emailVerified)}`}
          />

          <PasswordSection />

          <ConnectedAccountsSection />
        </SectionPanel>
      ) : null}
    </AppPage>
  );
}
