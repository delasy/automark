"use client";

import { routes } from "@automark/shared/constants";
import { withReturnPath } from "@automark/shared/utils";
import { Button } from "@automark/ui";
import { EnvelopeIcon } from "@heroicons/react/24/outline";
import { useLoginFlow } from "../../hooks/useLoginFlow";
import { stashForgotPasswordEmail } from "../../lib/forgot-password-email";
import { AuthEmailField } from "./AuthEmailField";
import { AuthError } from "./AuthError";
import { AuthField } from "./AuthField";
import { AuthHeading } from "./AuthHeading";
import { AuthStep } from "./AuthStep";
import { AuthSwitchPrompt } from "./AuthSwitchPrompt";
import { BackButton } from "./BackButton";
import { enterAdvances } from "./enter-advances";
import { GoogleAuthButton } from "./GoogleAuthButton";

export function LoginFlow() {
  const {
    editEmail,
    email,
    emailLocked,
    error,
    form,
    goToChoice,
    isSubmitting,
    returnPath,
    step,
    submitEmailStep,
    submitLogin,
  } = useLoginFlow();

  const signUpPrompt = (
    <AuthSwitchPrompt
      href={withReturnPath(routes.signup, returnPath)}
      linkLabel="sign up"
      prompt="don't have an account?"
    />
  );

  if (step === "choice") {
    return (
      <AuthStep autoFocus={false} stepKey="login-choice">
        <div className="flex flex-col gap-6">
          <AuthHeading
            subtitle="continue with Google or your work email."
            title="log in to your Automark account"
          />
          <div className="flex flex-col gap-2">
            <GoogleAuthButton errorCallbackPath={routes.login} label="continue with Google" />
            <Button
              className="w-full"
              color="neutral"
              onClick={editEmail}
              size="lg"
              variant="outline"
            >
              <EnvelopeIcon className="size-4" />
              continue with email
            </Button>
          </div>
          {signUpPrompt}
        </div>
      </AuthStep>
    );
  }

  if (step === "email") {
    return (
      <AuthStep stepKey="login-email">
        <div className="flex flex-col gap-6" onKeyDown={enterAdvances(submitEmailStep)}>
          <BackButton label="back to log in options" onClick={goToChoice} />
          <AuthHeading
            subtitle="we'll check if you already have an account."
            title="what's your email?"
          />
          <AuthEmailField
            error={form.formState.errors.email?.message}
            label="work email"
            {...form.register("email")}
          />
          <Button className="w-full" disabled={isSubmitting} onClick={submitEmailStep} size="lg">
            {isSubmitting ? "checking…" : "continue"}
          </Button>
          <AuthError className="mt-0" message={error} />
          {signUpPrompt}
        </div>
      </AuthStep>
    );
  }

  return (
    <AuthStep stepKey="login-password">
      <div className="flex flex-col gap-6" onKeyDown={enterAdvances(submitLogin)}>
        {emailLocked ? null : <BackButton label="back to email" onClick={editEmail} />}
        <AuthHeading
          subtitle={
            <>
              signing in as <strong className="font-medium text-fg">{email}</strong>.
            </>
          }
          title="enter your password"
        />
        <AuthField
          autoComplete="current-password"
          error={form.formState.errors.password?.message}
          label="password"
          placeholder="••••••••"
          type="password"
          {...form.register("password")}
        />
        <div className="flex flex-col gap-2">
          <Button className="w-full" disabled={isSubmitting} onClick={submitLogin} size="lg">
            {isSubmitting ? "signing in…" : "sign in"}
          </Button>
          <AuthError className="mt-0" message={error} />
          <Button
            className="self-center"
            color="neutral"
            href={withReturnPath(routes.forgotPassword, returnPath)}
            onClick={() => stashForgotPasswordEmail(email)}
            size="sm"
            variant="plain"
          >
            forgot password?
          </Button>
        </div>
      </div>
    </AuthStep>
  );
}
