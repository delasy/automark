"use client";

import { routes } from "@huglead/shared/constants";
import { withReturnPath } from "@huglead/shared/utils";
import { Button } from "@huglead/ui";
import { useSearchParams } from "next/navigation";
import { useAuthRedirect } from "../../hooks/useAuthRedirect";
import { useResetPassword } from "../../hooks/useResetPassword";
import { AuthBadgeIcon } from "./AuthBadgeIcon";
import { AuthError } from "./AuthError";
import { AuthField } from "./AuthField";
import { AuthHeading } from "./AuthHeading";
import { AuthStep } from "./AuthStep";
import { enterAdvances } from "./enter-advances";

export function ResetPasswordFlow() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const { returnPath } = useAuthRedirect();
  const { done, error, form, hasToken, isSubmitting, submit } = useResetPassword({ token });

  if (!hasToken) {
    return (
      <AuthStep autoFocus={false} stepKey="reset-invalid">
        <AuthBadgeIcon kind="clock" />
        <AuthHeading
          subtitle="This reset link is invalid or has expired. Request a new one to continue."
          title="Reset link expired"
        />
        <Button
          className="w-full"
          href={withReturnPath(routes.forgotPassword, returnPath)}
          size="lg"
        >
          Request a new link
        </Button>
      </AuthStep>
    );
  }

  if (done) {
    return (
      <AuthStep autoFocus={false} stepKey="reset-done">
        <AuthBadgeIcon kind="check" />
        <AuthHeading
          subtitle="You can now log in with your new password."
          title="Password updated"
        />
        <Button className="w-full" href={withReturnPath(routes.login, returnPath)} size="lg">
          Continue to log in
        </Button>
      </AuthStep>
    );
  }

  return (
    <AuthStep stepKey="reset-form">
      <AuthHeading
        subtitle="Choose a strong password you don't use elsewhere."
        title="Set a new password"
      />
      <div className="flex flex-col gap-4" onKeyDown={enterAdvances(submit)}>
        <AuthField
          autoComplete="new-password"
          error={form.formState.errors.password?.message}
          label="New password"
          placeholder="At least 8 characters"
          type="password"
          {...form.register("password")}
        />
        <AuthField
          autoComplete="new-password"
          error={form.formState.errors.confirm?.message}
          label="Confirm password"
          placeholder="Re-enter password"
          type="password"
          {...form.register("confirm")}
        />
        <Button className="mt-1 w-full" disabled={isSubmitting} onClick={submit} size="lg">
          {isSubmitting ? "Updating…" : "Set new password"}
        </Button>
      </div>

      <AuthError message={error} />
    </AuthStep>
  );
}
