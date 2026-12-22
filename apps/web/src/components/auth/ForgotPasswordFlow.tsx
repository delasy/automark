"use client";

import { routes } from "@automark/shared/constants";
import { withReturnPath } from "@automark/shared/utils";
import { Button, Text } from "@automark/ui";
import Link from "next/link";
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
    turnstileToken,
  } = useForgotPassword();

  if (sent) {
    return (
      <AuthStep autoFocus={false} stepKey="forgot-sent">
        <AuthBadgeIcon kind="mail-open" />
        <div className="mt-4">
          <AuthHeading
            subtitle={
              <>
                if an account exists for <span className="text-fg">{email}</span>, a reset link is
                on its way.
              </>
            }
            title="check your inbox"
          />
        </div>
        <Text className="m-0 mt-6 text-center text-sm">
          <Link
            className="text-fg-muted underline-offset-2 hover:text-fg hover:underline"
            href={withReturnPath(routes.login, currentReturnPath())}
          >
            back to login
          </Link>
        </Text>
      </AuthStep>
    );
  }

  return (
    <AuthStep stepKey="forgot-email">
      <BackButton
        label="back to login"
        onClick={() => router.push(withReturnPath(routes.login, currentReturnPath()))}
      />

      <div className="mt-6">
        <AuthHeading title="reset your password" />
      </div>

      <div className="mt-6 flex flex-col gap-4" onKeyDown={enterAdvances(submit)}>
        <AuthEmailField error={form.formState.errors.email?.message} {...form.register("email")} />
        <TurnstileWidget onError={onTurnstileError} onToken={onTurnstileToken} />
        <Button
          className="w-full"
          disabled={turnstileToken === null || isSubmitting}
          onClick={submit}
          size="lg"
        >
          {isSubmitting ? "sending…" : "send reset link"}
        </Button>
      </div>

      <AuthError message={error} />
    </AuthStep>
  );
}
