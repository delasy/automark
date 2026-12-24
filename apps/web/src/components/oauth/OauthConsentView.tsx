"use client";

import { ArrowPathIcon } from "@heroicons/react/24/outline";
import { routes } from "@huglead/shared/constants";
import { withReturnPath } from "@huglead/shared/utils";
import { Button, Text } from "@huglead/ui";
import { useState } from "react";
import { useConsentDecision } from "../../hooks/useConsentDecision";
import { useMisclickGuard } from "../../hooks/useMisclickGuard";
import { useSwitchAccount } from "../../hooks/useSwitchAccount";
import type { ConsentRequest } from "../../lib/oauth-request";
import { AuthBadgeIcon } from "../auth/AuthBadgeIcon";
import { AuthHeading } from "../auth/AuthHeading";
import { InviteShell } from "../invites/InviteShell";
import { LogoTile } from "../LogoTile";
import { Note } from "../Note";

interface OauthConsentViewProps {
  assistantName: string;
  email: string;
  hasActivePlan: boolean;
  request: ConsentRequest;
}

export function OauthConsentView({
  assistantName,
  email,
  hasActivePlan,
  request,
}: Readonly<OauthConsentViewProps>) {
  const decision = useConsentDecision();
  const { isSwitching, switchAccount } = useSwitchAccount(
    withReturnPath(routes.login, request.restartPath),
  );
  const [payingLater, setPayingLater] = useState(false);
  const isBusy = decision.isSending || isSwitching;

  if (decision.isExpired) {
    return <RequestExpired restartPath={request.restartPath} />;
  }

  return (
    <InviteShell>
      <LogoTile className="mb-5 size-13" />
      <AuthHeading
        level={3}
        subtitle={
          <>
            <span className="block">
              Signed in as <strong className="font-medium text-fg">{email}</strong>
            </span>
            <Button disabled={isBusy} onClick={switchAccount} variant="inline">
              {isSwitching ? "Switching…" : "Switch account"}
            </Button>
          </>
        }
        title={
          <>
            Connect <bdi>{assistantName}</bdi> to Huglead
          </>
        }
      />

      {hasActivePlan || payingLater ? (
        <ConsentQuestion
          isAllowing={decision.isAllowing}
          isBusy={isBusy}
          onDecide={decision.decide}
          returnsTo={request.returnsTo}
        />
      ) : (
        <CheckoutOffer
          isBusy={isBusy}
          onPayLater={() => setPayingLater(true)}
          restartPath={request.restartPath}
        />
      )}
    </InviteShell>
  );
}

interface ConsentQuestionProps {
  isAllowing: boolean;
  isBusy: boolean;
  onDecide: (accept: boolean) => void;
  returnsTo: string;
}

function ConsentQuestion({
  isAllowing,
  isBusy,
  onDecide,
  returnsTo,
}: Readonly<ConsentQuestionProps>) {
  const isGuarding = useMisclickGuard();

  const decide = (accept: boolean) => {
    if (!isGuarding) {
      onDecide(accept);
    }
  };

  return (
    <>
      <Text className="mb-4 text-row/5.25 text-pretty text-fg-soft">
        It can read your leads, change your settings in Huglead, and see your name and email.
      </Text>
      <Note className="mb-4" tone="accent">
        You&apos;ll go back to <b className="font-semibold">{returnsTo}</b>. Only continue if you
        started this yourself.
      </Note>

      <div className="flex flex-col gap-2.5">
        <Button
          className="w-full"
          disabled={isBusy}
          onClick={() => decide(true)}
          size="lg"
          softDisabled={isGuarding}
        >
          {isAllowing ? "Allowing…" : "Allow"}
        </Button>
        <Button
          className="w-full"
          disabled={isBusy}
          onClick={() => decide(false)}
          size="lg"
          softDisabled={isGuarding}
          variant="outline"
        >
          Cancel
        </Button>
      </div>
    </>
  );
}

interface CheckoutOfferProps {
  isBusy: boolean;
  onPayLater: () => void;
  restartPath: string;
}

function CheckoutOffer({ isBusy, onPayLater, restartPath }: Readonly<CheckoutOfferProps>) {
  return (
    <>
      <Note className="mb-4" tone="accent">
        Huglead needs an active plan to find leads.
      </Note>

      <div className="flex flex-col gap-2.5">
        <Button className="w-full" href={withReturnPath(routes.onboarding, restartPath)} size="lg">
          Continue to checkout
        </Button>
        <Button
          className="w-full"
          disabled={isBusy}
          onClick={onPayLater}
          size="lg"
          variant="outline"
        >
          Connect now, pay later
        </Button>
      </div>
    </>
  );
}

interface RequestExpiredProps {
  restartPath: string;
}

function RequestExpired({ restartPath }: Readonly<RequestExpiredProps>) {
  return (
    <InviteShell>
      <AuthBadgeIcon kind="clock" />
      <AuthHeading
        level={3}
        subtitle="It was open for too long. Try again to get a new one."
        title="This request expired"
      />
      <Button className="w-full" href={restartPath} size="lg">
        <ArrowPathIcon />
        Try again
      </Button>
    </InviteShell>
  );
}
