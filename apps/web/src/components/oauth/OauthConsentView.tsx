"use client";

import { routes } from "@huglead/shared/constants";
import { withReturnPath } from "@huglead/shared/utils";
import { Button, Heading, Text } from "@huglead/ui";
import { useState } from "react";
import { useConsentDecision } from "../../hooks/useConsentDecision";
import { useMisclickGuard } from "../../hooks/useMisclickGuard";
import { useSwitchAccount } from "../../hooks/useSwitchAccount";
import type { ConsentRequest } from "../../lib/oauth-request";
import { OauthShell } from "./OauthShell";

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
  const { isSwitching, switchAccount } = useSwitchAccount(request.restartPath);
  const [payingLater, setPayingLater] = useState(false);
  const isBusy = decision.isSending || isSwitching;

  if (decision.isExpired) {
    return <RequestExpired restartPath={request.restartPath} />;
  }

  return (
    <OauthShell>
      <div className="flex flex-col gap-1.5">
        <Heading className="text-balance wrap-anywhere" level={3}>
          Connect <bdi>{assistantName}</bdi> to Huglead
        </Heading>
        <Text as="div" className="flex flex-wrap gap-x-2 text-fg-muted">
          <span>
            Signed in as <span className="font-mono wrap-anywhere text-fg">{email}</span>
          </span>
          <Button color="neutral" disabled={isBusy} onClick={switchAccount} variant="inline">
            {isSwitching ? "Switching…" : "Switch account"}
          </Button>
        </Text>
      </div>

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
    </OauthShell>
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

  // Soft-disabled while guarding, so that a keyboard user who comes back keeps their focus.
  return (
    <>
      <div className="flex flex-col gap-3">
        <Text className="text-fg-muted">
          It can read your leads, change your settings in Huglead, and see your name and email.
        </Text>
        <Text className="text-fg-muted">
          You&apos;ll go back to <span className="wrap-anywhere text-fg">{returnsTo}</span>. Only
          continue if you started this yourself.
        </Text>
      </div>

      <div className="flex flex-col gap-2.5">
        <Button disabled={isBusy} onClick={() => decide(true)} softDisabled={isGuarding}>
          {isAllowing ? "Allowing…" : "Allow"}
        </Button>
        <Button
          color="neutral"
          disabled={isBusy}
          onClick={() => decide(false)}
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
      <Text className="text-fg-muted">Huglead needs an active plan to find leads.</Text>

      <div className="flex flex-col gap-2.5">
        <Button href={withReturnPath(routes.onboarding, restartPath)}>Continue to checkout</Button>
        <Button color="neutral" disabled={isBusy} onClick={onPayLater} variant="plain">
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
    <OauthShell>
      <Heading level={3}>This request expired</Heading>
      <Button href={restartPath}>Try again</Button>
    </OauthShell>
  );
}
