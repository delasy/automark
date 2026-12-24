"use client";

import { Button, Text } from "@huglead/ui";
import { useEffect, useState } from "react";
import { useColorScheme } from "../../hooks/useColorScheme";
import {
  PADDLE_CHECKOUT_FRAME_CLASS,
  usePaddle,
  type CheckoutAnalyticsContext,
} from "../../hooks/usePaddle";

interface PaddleCheckoutFrameProps {
  analytics?: CheckoutAnalyticsContext;
  onCompleted: () => void;
  transactionId: string;
}

interface BlockedMessageState {
  failed: boolean;
  isConfigured: boolean;
}

function getBlockedMessage({ failed, isConfigured }: Readonly<BlockedMessageState>): string | null {
  if (failed) {
    return "We couldn't load the checkout. Nothing has been charged.";
  }

  return isConfigured
    ? null
    : "Checkout isn't available right now. Nothing has been charged. Try again in a few minutes.";
}

// Paddle's loader keeps its first failure until the page reloads, so a new attempt needs one.
function reloadPage(): void {
  window.location.reload();
}

export function PaddleCheckoutFrame({
  analytics,
  onCompleted,
  transactionId,
}: Readonly<PaddleCheckoutFrameProps>) {
  const { closeCheckout, isConfigured, isReady, loadFailed, openCheckout } = usePaddle();
  const theme = useColorScheme();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!isReady) {
      return;
    }

    const result = openCheckout({
      analytics,
      onClosed: () => {},
      onCompleted,
      theme,
      transactionId,
    });

    setFailed(result === "failed");

    return () => {
      closeCheckout();
    };
  }, [analytics, closeCheckout, isReady, onCompleted, openCheckout, theme, transactionId]);

  const blockedMessage = getBlockedMessage({ failed: failed || loadFailed, isConfigured });

  return (
    <div className="flex flex-col gap-3">
      {blockedMessage !== null ? (
        <>
          <div className="rounded-md bg-danger-tint p-3 inset-ring inset-ring-danger-line">
            <Text className="text-sm text-fg-muted">{blockedMessage}</Text>
          </div>
          <Button className="self-start" onClick={reloadPage} size="sm">
            Try again
          </Button>
        </>
      ) : !isReady ? (
        <Text className="text-sm text-fg-muted">Loading checkout…</Text>
      ) : (
        <div className={PADDLE_CHECKOUT_FRAME_CLASS} />
      )}
    </div>
  );
}
