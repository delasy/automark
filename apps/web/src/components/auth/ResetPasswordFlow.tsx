"use client";

import { routes } from "@automark/shared/constants";
import { withReturnPath } from "@automark/shared/utils";
import { Button } from "@automark/ui";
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
        <AuthHeading
          subtitle="this reset link is invalid or has expired. request a new one to continue."
          title="reset link expired"
        />
        <div className="mt-6">
          <Button
            className="w-full"
            href={withReturnPath(routes.forgotPassword, returnPath)}
            size="lg"
          >
            request a new link
          </Button>
        </div>
      </AuthStep>
    );
  }

  if (done) {
    return (
      <AuthStep autoFocus={false} stepKey="reset-done">
        <AuthBadgeIcon kind="check" />
        <div className="mt-4">
          <AuthHeading
            subtitle="you can now log in with your new password."
            title="password updated"
          />
        </div>
        <div className="mt-6">
          <Button className="w-full" href={withReturnPath(routes.login, returnPath)} size="lg">
            continue to log in
          </Button>
        </div>
      </AuthStep>
    );
  }

  return (
    <AuthStep stepKey="reset-form">
      <AuthHeading
        subtitle="choose a strong password you don't use elsewhere."
        title="set a new password"
      />
      <div className="mt-6 flex flex-col gap-4" onKeyDown={enterAdvances(submit)}>
        <AuthField
          autoComplete="new-password"
          error={form.formState.errors.password?.message}
          label="new password"
          placeholder="at least 8 characters"
          type="password"
          {...form.register("password")}
        />
        <AuthField
          autoComplete="new-password"
          error={form.formState.errors.confirm?.message}
          label="confirm password"
          placeholder="re-enter password"
          type="password"
          {...form.register("confirm")}
        />
        <Button className="w-full" disabled={isSubmitting} onClick={submit} size="lg">
          {isSubmitting ? "updating…" : "set new password"}
        </Button>
      </div>
      <AuthError message={error} />
    </AuthStep>
  );
}
