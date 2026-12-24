"use client";

import { Button, cn } from "@huglead/ui";
import { useEffect, useState } from "react";
import {
  PADDLE_CHECKOUT_FRAME_CLASS,
  usePaddle,
  type CheckoutAnalyticsContext,
} from "../../hooks/usePaddle";
import { Note } from "../Note";
import { PaddleCheckoutLoading } from "./PaddleCheckoutLoading";

interface PaddleCheckoutFrameProps {
  analytics?: CheckoutAnalyticsContext;
  frameClassName?: string;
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

function reloadPage(): void {
  window.location.reload();
}

export function PaddleCheckoutFrame({
  analytics,
  frameClassName,
  onCompleted,
  transactionId,
}: Readonly<PaddleCheckoutFrameProps>) {
  const { closeCheckout, isConfigured, isReady, loadFailed, openCheckout } = usePaddle();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!isReady) {
      return;
    }

    const result = openCheckout({
      analytics,
      onClosed: () => {},
      onCompleted,
      theme: "light",
      transactionId,
    });

    setFailed(result === "failed");

    return () => {
      closeCheckout();
    };
  }, [analytics, closeCheckout, isReady, onCompleted, openCheckout, transactionId]);

  const blockedMessage = getBlockedMessage({ failed: failed || loadFailed, isConfigured });

  if (blockedMessage !== null) {
    return (
      <Note
        action={
          <Button color="neutral" onClick={reloadPage} size="sm" variant="outline">
            Try again
          </Button>
        }
        tone="danger"
      >
        {blockedMessage}
      </Note>
    );
  }

  if (!isReady) {
    return <PaddleCheckoutLoading />;
  }

  return (
    <div className={cn("overflow-x-auto", frameClassName)}>
      <div className={PADDLE_CHECKOUT_FRAME_CLASS} />
    </div>
  );
}
