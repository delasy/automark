"use client";

import { cn } from "@huglead/ui";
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
    return "We couldn't load the checkout. Refresh the page and try again.";
  }

  return isConfigured ? null : "Checkout isn't available right now. Try again in a few minutes.";
}

export function PaddleCheckoutFrame({
  analytics,
  frameClassName,
  onCompleted,
  transactionId,
}: Readonly<PaddleCheckoutFrameProps>) {
  const { closeCheckout, isConfigured, isReady, openCheckout } = usePaddle();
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

  const blockedMessage = getBlockedMessage({ failed, isConfigured });

  if (blockedMessage !== null) {
    return <Note tone="danger">{blockedMessage}</Note>;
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
