"use client";

import { routes } from "@automark/shared/constants";
import { fromBase64Url } from "@automark/shared/utils";
import { Button, Text } from "@automark/ui";
import * as z from "zod";
import { useApproveEmailChange } from "../../hooks/useApproveEmailChange";
import { EMAIL_CHANGE_LINK_INVALID_MESSAGE } from "../../lib/email-change-link-errors";
import { AuthBadgeIcon } from "./AuthBadgeIcon";
import { AuthHeading } from "./AuthHeading";
import { AuthStep } from "./AuthStep";

const ChangeEmailTokenPayloadSchema = z.object({ updateTo: z.email() });

function decodedJsonOrNull(segment: string): unknown {
  try {
    const parsed: unknown = JSON.parse(new TextDecoder().decode(fromBase64Url(segment)));
    return parsed;
  } catch {
    return null;
  }
}

function requestedEmail(token: string): string | null {
  const [, segment] = token.split(".");

  if (segment === undefined) {
    return null;
  }

  const payload = ChangeEmailTokenPayloadSchema.safeParse(decodedJsonOrNull(segment));

  return payload.success ? payload.data.updateTo : null;
}

interface ApprovalFailedProps {
  message: string;
}

function ApprovalFailed({ message }: Readonly<ApprovalFailedProps>) {
  return (
    <AuthStep autoFocus={false} stepKey="approve-email-failed">
      <AuthHeading subtitle={message} title="Couldn't approve the change" />
      <div className="mt-6">
        <Button className="w-full" href={routes.account} size="lg">
          Go to account settings
        </Button>
      </div>
    </AuthStep>
  );
}

function ApprovalDone() {
  return (
    <AuthStep autoFocus={false} stepKey="approve-email-done">
      <AuthBadgeIcon kind="check" />
      <div className="mt-4">
        <AuthHeading
          subtitle="Now open the link we sent to your new address to finish."
          title="Change approved"
        />
      </div>
    </AuthStep>
  );
}

interface ApprovalRequestProps {
  approving: boolean;
  newEmail: string | null;
  onApprove: () => void;
}

function ApprovalRequest({ approving, newEmail, onApprove }: Readonly<ApprovalRequestProps>) {
  return (
    <AuthStep autoFocus={false} stepKey="approve-email-request">
      <div className="break-words">
        <AuthHeading
          subtitle={
            newEmail === null ? (
              "Someone asked to move this Automark account to a new email address."
            ) : (
              <>
                Someone asked to move this Automark account to{" "}
                <span className="font-medium text-fg">{newEmail}</span>.
              </>
            )
          }
          title="Approve email change"
        />
      </div>

      <div className="mt-6">
        <Button className="w-full" disabled={approving} onClick={onApprove} size="lg">
          {approving ? "Approving…" : "Approve change"}
        </Button>
      </div>

      <Text className="m-0 mt-5 text-xs text-fg-muted">
        If this wasn&apos;t you, ignore the email. Nothing changes unless you approve.
      </Text>
    </AuthStep>
  );
}

interface EmailChangeApprovalProps {
  token: string;
}

function EmailChangeApproval({ token }: Readonly<EmailChangeApprovalProps>) {
  const { approve, error, status } = useApproveEmailChange(token);

  if (status === "approved") {
    return <ApprovalDone />;
  }

  if (status === "failed") {
    return <ApprovalFailed message={error ?? EMAIL_CHANGE_LINK_INVALID_MESSAGE} />;
  }

  return (
    <ApprovalRequest
      approving={status === "approving"}
      newEmail={requestedEmail(token)}
      onApprove={() => void approve()}
    />
  );
}

interface ApproveEmailChangeFlowProps {
  token: string | null;
}

export function ApproveEmailChangeFlow({ token }: Readonly<ApproveEmailChangeFlowProps>) {
  if (token === null || token === "") {
    return <ApprovalFailed message={EMAIL_CHANGE_LINK_INVALID_MESSAGE} />;
  }

  return <EmailChangeApproval token={token} />;
}
