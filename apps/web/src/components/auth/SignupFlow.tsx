"use client";

import { EnvelopeIcon } from "@heroicons/react/24/outline";
import { routes } from "@huglead/shared/constants";
import { withReturnPath } from "@huglead/shared/utils";
import { Button, Link, Text } from "@huglead/ui";
import { useSignupFlow } from "../../hooks/useSignupFlow";
import { AuthBadgeIcon } from "./AuthBadgeIcon";
import { AuthEmailField } from "./AuthEmailField";
import { AuthError } from "./AuthError";
import { AuthField } from "./AuthField";
import { AuthHeading } from "./AuthHeading";
import { AuthStep } from "./AuthStep";
import { AuthSwitchPrompt } from "./AuthSwitchPrompt";
import { BackButton } from "./BackButton";
import { enterAdvances } from "./enter-advances";
import { GoogleAuthButton } from "./GoogleAuthButton";
import { ResendVerificationCaption } from "./ResendVerificationCaption";
import { TurnstileWidget } from "./TurnstileWidget";

export function SignupFlow() {
  const {
    acceptedTerms,
    chooseEmail,
    email,
    emailLocked,
    error,
    form,
    goBack,
    isSubmitting,
    onTurnstileError,
    onTurnstileToken,
    redirectTo,
    resendVerification,
    returnPath,
    step,
    submitEmailStep,
    submitProfileStep,
    submitSignup,
    trackGoogleChosen,
    turnstileRef,
    turnstileToken,
  } = useSignupFlow();

  const logInPrompt = (
    <AuthSwitchPrompt
      href={withReturnPath(routes.login, returnPath)}
      linkLabel="Log in"
      prompt="Already have an account?"
    />
  );

  if (step === "choice") {
    return (
      <AuthStep autoFocus={false} stepKey="signup-choice">
        <AuthHeading
          subtitle="Start with Google or your work email."
          title="Create your Huglead account"
        />

        <div className="flex flex-col gap-2.5">
          <GoogleAuthButton
            errorCallbackPath={routes.signup}
            label="Sign up with Google"
            onStart={trackGoogleChosen}
            requestSignUp
          />
          <Button
            className="w-full"
            color="neutral"
            onClick={chooseEmail}
            size="lg"
            variant="outline"
          >
            <EnvelopeIcon />
            Sign up with email
          </Button>
        </div>

        <Text className="mt-4 text-label/5 text-fg-muted">
          By signing up, you accept our{" "}
          <Link className="font-medium" href={routes.terms}>
            terms
          </Link>{" "}
          and{" "}
          <Link className="font-medium" href={routes.privacy}>
            privacy policy
          </Link>
          .
        </Text>

        {logInPrompt}
      </AuthStep>
    );
  }

  if (step === "email") {
    return (
      <AuthStep stepKey="signup-email">
        <div onKeyDown={enterAdvances(submitEmailStep)}>
          <BackButton label="Back to sign up" onClick={() => goBack("choice")} />
          <AuthHeading subtitle="We'll send a link to confirm it." title="What's your email?" />
          <AuthEmailField
            error={form.formState.errors.email?.message}
            label="Work email"
            {...form.register("email")}
          />
          <Button className="mt-4 w-full" onClick={submitEmailStep} size="lg">
            Continue
          </Button>
          {logInPrompt}
        </div>
      </AuthStep>
    );
  }

  if (step === "profile") {
    return (
      <AuthStep stepKey="signup-profile">
        <div onKeyDown={enterAdvances(submitProfileStep)}>
          {emailLocked ? null : (
            <BackButton label="Back to email" onClick={() => goBack("email")} />
          )}

          <AuthHeading
            subtitle={
              emailLocked ? (
                <>
                  You&apos;re joining as <strong className="font-medium text-fg">{email}</strong>.
                </>
              ) : undefined
            }
            title="Set up your profile"
          />

          <div className="flex flex-col gap-4">
            <AuthField
              autoComplete="name"
              error={form.formState.errors.name?.message}
              label="Full name"
              placeholder="Ada Lovelace"
              type="text"
              {...form.register("name")}
            />
            <AuthField
              autoComplete="new-password"
              error={form.formState.errors.password?.message}
              label="Password"
              placeholder="At least 8 characters"
              type="password"
              {...form.register("password")}
            />
          </div>
          <Button className="mt-5 w-full" onClick={submitProfileStep} size="lg">
            Continue
          </Button>
        </div>
      </AuthStep>
    );
  }

  if (step === "review") {
    return (
      <AuthStep autoFocus={false} stepKey="signup-review">
        <BackButton label="Back to profile" onClick={() => goBack("profile")} />

        <AuthHeading
          subtitle={
            <>
              You&apos;re creating an account for{" "}
              <strong className="font-medium text-fg">{email}</strong>.
            </>
          }
          title="Review and accept"
        />

        <label className="flex cursor-pointer items-start gap-2.75">
          <input
            className="mt-px size-4.5 shrink-0 cursor-pointer accent-accent"
            type="checkbox"
            {...form.register("terms")}
          />
          <span className="text-row/5.25 text-fg-soft">
            I agree to the{" "}
            <Link className="font-medium" href={routes.terms}>
              Terms of Service
            </Link>{" "}
            and{" "}
            <Link className="font-medium" href={routes.privacy}>
              Privacy Policy
            </Link>
            .
          </span>
        </label>

        <div className="mt-4.5 flex flex-col gap-4">
          <TurnstileWidget
            onError={onTurnstileError}
            onToken={onTurnstileToken}
            ref={turnstileRef}
          />

          <Button
            className="w-full"
            disabled={!acceptedTerms || turnstileToken === null || isSubmitting}
            onClick={submitSignup}
            size="lg"
          >
            {isSubmitting ? "Creating account…" : "Create account"}
          </Button>
        </div>

        <AuthError message={error} />
      </AuthStep>
    );
  }

  return (
    <AuthStep autoFocus={false} stepKey="signup-success">
      {emailLocked ? null : <BackButton label="Back to email" onClick={() => goBack("email")} />}

      <AuthBadgeIcon kind="mail-open" />
      <AuthHeading
        subtitle={
          <>
            We sent a verification link to <strong className="font-medium text-fg">{email}</strong>.
            Confirm it to finish setting up.
          </>
        }
        title="Check your inbox"
      />

      <Button className="w-full" color="neutral" href={redirectTo} size="lg" variant="outline">
        Continue
      </Button>
      <ResendVerificationCaption resendVerification={resendVerification} />
    </AuthStep>
  );
}
