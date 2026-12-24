"use client";

import { routes } from "@huglead/shared/constants";
import { withReturnPath } from "@huglead/shared/utils";
import { Button, Link } from "@huglead/ui";
import { useRouter } from "next/navigation";
import { useForgotPassword } from "../../hooks/useForgotPassword";
import { currentReturnPath } from "../../lib/return-path";
import { AuthBadgeIcon } from "./AuthBadgeIcon";
import { AuthEmailField } from "./AuthEmailField";
import { AuthError } from "./AuthError";
import { AuthHeading } from "./AuthHeading";
import { AuthStep } from "./AuthStep";
import { BackButton } from "./BackButton";
import { enterAdvances } from "./enter-advances";
import { TurnstileWidget } from "./TurnstileWidget";

export function ForgotPasswordFlow() {
  const router = useRouter();

  const {
    email,
    error,
    form,
    isSubmitting,
    onTurnstileError,
    onTurnstileToken,
    sent,
    submit,
    turnstileRef,
    turnstileToken,
  } = useForgotPassword();

  if (sent) {
    return (
      <AuthStep autoFocus={false} stepKey="forgot-sent">
        <AuthBadgeIcon kind="mail-open" />
        <AuthHeading
          subtitle={
            <>
              If an account exists for <strong className="font-medium text-fg">{email}</strong>, a
              reset link is on its way.
            </>
          }
          title="Check your inbox"
        />

        <Link
          className="text-row/5.25 font-medium"
          href={withReturnPath(routes.login, currentReturnPath())}
        >
          Back to login
        </Link>
      </AuthStep>
    );
  }

  return (
    <AuthStep stepKey="forgot-email">
      <BackButton
        label="Back to login"
        onClick={() => router.push(withReturnPath(routes.login, currentReturnPath()))}
      />

      <AuthHeading title="Reset your password" />

      <div className="flex flex-col gap-4" onKeyDown={enterAdvances(submit)}>
        <AuthEmailField error={form.formState.errors.email?.message} {...form.register("email")} />
        <TurnstileWidget onError={onTurnstileError} onToken={onTurnstileToken} ref={turnstileRef} />
        <Button
          className="w-full"
          disabled={turnstileToken === null || isSubmitting}
          onClick={submit}
          size="lg"
        >
          {isSubmitting ? "Sending…" : "Send reset link"}
        </Button>
      </div>

      <AuthError message={error} />
    </AuthStep>
  );
}
