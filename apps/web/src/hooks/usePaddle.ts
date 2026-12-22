"use client";

import {
  paddleCheckoutAnalyticsEvents,
  type AnalyticsEventProperties,
  type CheckoutAnalyticsEventName,
} from "@automark/shared/constants";
import {
  CheckoutEventNames,
  initializePaddle,
  type Paddle,
  type PaddleEventData,
} from "@paddle/paddle-js";
import { useCallback, useEffect, useRef, useState } from "react";
import { clientEnv } from "../env/client";
import { captureAnalyticsEvent } from "../lib/analytics";
import { reportError } from "../lib/error-reporting";

export const PADDLE_CHECKOUT_FRAME_CLASS = "paddle-inline-checkout";

export type CheckoutAnalyticsContext = Omit<
  AnalyticsEventProperties[CheckoutAnalyticsEventName],
  "error_code"
>;

interface ActiveCheckout {
  analytics: CheckoutAnalyticsContext | null;
  onClosed: () => void;
  onCompleted: () => void;
}

interface OpenCheckoutOptions {
  analytics?: CheckoutAnalyticsContext;
  onClosed: () => void;
  onCompleted: () => void;
  theme: "light" | "dark";
  transactionId: string;
}

export type OpenCheckoutResult = "failed" | "not-ready" | "ok";

interface UsePaddleResult {
  closeCheckout: () => void;
  isConfigured: boolean;
  isReady: boolean;
  openCheckout: (options: OpenCheckoutOptions) => OpenCheckoutResult;
}

let paddleInstance: Paddle | null = null;
let paddlePromise: Promise<Paddle | undefined> | null = null;
let activeCheckout: ActiveCheckout | null = null;

function captureCheckoutEvent(event: PaddleEventData): void {
  const context = activeCheckout?.analytics ?? null;
  const analyticsEvent =
    event.name === undefined ? undefined : paddleCheckoutAnalyticsEvents.get(event.name);

  if (context === null || analyticsEvent === undefined) {
    return;
  }

  const errorCode = typeof event.code === "string" && event.code !== "" ? event.code : null;

  captureAnalyticsEvent(
    analyticsEvent,
    errorCode === null ? { ...context } : { ...context, error_code: errorCode },
  );
}

function handlePaddleEvent(event: PaddleEventData): void {
  captureCheckoutEvent(event);

  if (event.name === CheckoutEventNames.CHECKOUT_COMPLETED) {
    activeCheckout?.onCompleted();
  } else if (event.name === CheckoutEventNames.CHECKOUT_CLOSED) {
    activeCheckout?.onClosed();
  }
}

function ensurePaddle(token: string): Promise<Paddle | undefined> {
  if (paddlePromise === null) {
    paddlePromise = initializePaddle({
      token,
      environment: clientEnv.NEXT_PUBLIC_PADDLE_ENVIRONMENT,
      eventCallback: handlePaddleEvent,
    })
      .then((paddle) => {
        paddleInstance = paddle ?? null;
        return paddle;
      })
      .catch((err: unknown) => {
        reportError(err, { extra: { phase: "paddle_init" } });
        paddlePromise = null;
        return undefined;
      });
  }

  return paddlePromise;
}

export function usePaddle(): UsePaddleResult {
  const activeCheckoutRef = useRef<ActiveCheckout | null>(null);
  const token = clientEnv.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN;
  const isConfigured = token !== undefined && token !== "";
  const [isReady, setIsReady] = useState(paddleInstance !== null);

  useEffect(() => {
    if (token === undefined || token === "") {
      return;
    }

    let cancelled = false;

    void ensurePaddle(token).then((paddle) => {
      if (!cancelled && paddle !== undefined) {
        setIsReady(true);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [token]);

  const openCheckout = useCallback(
    ({
      analytics,
      onClosed,
      onCompleted,
      theme,
      transactionId,
    }: OpenCheckoutOptions): OpenCheckoutResult => {
      if (paddleInstance === null || transactionId === "") {
        return "not-ready";
      }

      activeCheckoutRef.current = { analytics: analytics ?? null, onClosed, onCompleted };
      activeCheckout = activeCheckoutRef.current;

      try {
        paddleInstance.Checkout.open({
          settings: {
            displayMode: "inline",
            frameTarget: PADDLE_CHECKOUT_FRAME_CLASS,
            frameInitialHeight: 450,
            frameStyle: "width:100%;min-width:312px;background-color:transparent;border:none;",
            theme,
          },
          transactionId,
        });

        return "ok";
      } catch (err) {
        reportError(err, { extra: { phase: "paddle_checkout_open", transactionId } });
        return "failed";
      }
    },
    [],
  );

  const closeCheckout = useCallback(() => {
    if (paddleInstance === null) {
      return;
    }

    try {
      paddleInstance.Checkout.close();
    } catch (err) {
      reportError(err, { extra: { phase: "paddle_checkout_close" } });
    }
  }, []);

  return { closeCheckout, isConfigured, isReady, openCheckout };
}
