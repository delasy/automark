"use client";

import { EnvelopeIcon } from "@heroicons/react/24/outline";
import { routes } from "@huglead/shared/constants";
import { withReturnPath } from "@huglead/shared/utils";
import { Button } from "@huglead/ui";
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
      linkLabel="Sign up"
      prompt="Don't have an account?"
    />
  );

  if (step === "choice") {
    return (
      <AuthStep autoFocus={false} stepKey="login-choice">
        <AuthHeading
          subtitle="Continue with Google or your work email."
          title="Log in to your Huglead account"
        />

        <div className="flex flex-col gap-2.5">
          <GoogleAuthButton errorCallbackPath={routes.login} label="Continue with Google" />
          <Button
            className="w-full"
            color="neutral"
            onClick={editEmail}
            size="lg"
            variant="outline"
          >
            <EnvelopeIcon />
            Continue with email
          </Button>
        </div>

        {signUpPrompt}
      </AuthStep>
    );
  }

  if (step === "email") {
    return (
      <AuthStep stepKey="login-email">
        <div onKeyDown={enterAdvances(submitEmailStep)}>
          <BackButton label="Back to log in options" onClick={goToChoice} />

          <AuthHeading
            subtitle="We'll check if you already have an account."
            title="What's your email?"
          />

          <AuthEmailField
            error={form.formState.errors.email?.message}
            label="Work email"
            {...form.register("email")}
          />

          <Button
            className="mt-4 w-full"
            disabled={isSubmitting}
            onClick={submitEmailStep}
            size="lg"
          >
            {isSubmitting ? "Checking…" : "Continue"}
          </Button>

          <AuthError message={error} />

          {signUpPrompt}
        </div>
      </AuthStep>
    );
  }

  return (
    <AuthStep stepKey="login-password">
      <div className="flex flex-col" onKeyDown={enterAdvances(submitLogin)}>
        {emailLocked ? null : <BackButton label="Back to email" onClick={editEmail} />}

        <AuthHeading
          subtitle={
            <>
              Signing in as <strong className="font-medium text-fg">{email}</strong>.
            </>
          }
          title="Enter your password"
        />

        <AuthField
          autoComplete="current-password"
          error={form.formState.errors.password?.message}
          label="Password"
          placeholder="••••••••"
          type="password"
          {...form.register("password")}
        />

        <Button className="mt-4 w-full" disabled={isSubmitting} onClick={submitLogin} size="lg">
          {isSubmitting ? "Signing in…" : "Sign in"}
        </Button>

        <AuthError message={error} />

        <Button
          className="mt-2.5 -mb-2 self-center"
          color="neutral"
          href={withReturnPath(routes.forgotPassword, returnPath)}
          onClick={() => stashForgotPasswordEmail(email)}
          variant="plain"
        >
          Forgot password?
        </Button>
      </div>
    </AuthStep>
  );
}
