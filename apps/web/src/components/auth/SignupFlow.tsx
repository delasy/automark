"use client";

import { EnvelopeIcon } from "@heroicons/react/24/outline";
import { routes } from "@huglead/shared/constants";
import { withReturnPath } from "@huglead/shared/utils";
import { Button, cn, Text } from "@huglead/ui";
import Link from "next/link";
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
    turnstileToken,
  } = useSignupFlow();

  const logInPrompt = (
    <AuthSwitchPrompt
      href={withReturnPath(routes.login, returnPath)}
      linkLabel="log in"
      prompt="already have an account?"
    />
  );

  if (step === "choice") {
    return (
      <AuthStep autoFocus={false} stepKey="signup-choice">
        <div className="flex flex-col gap-6">
          <AuthHeading
            subtitle="start with Google or your work email."
            title="create your Huglead account"
          />
          <div className="flex flex-col gap-2">
            <GoogleAuthButton
              errorCallbackPath={routes.signup}
              label="sign up with Google"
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
              <EnvelopeIcon className="size-4" />
              sign up with email
            </Button>
          </div>
          <Text className="m-0 text-xs text-fg-muted">
            by signing up, you accept our{" "}
            <Link className="text-fg underline underline-offset-2" href={routes.terms}>
              terms
            </Link>{" "}
            and{" "}
            <Link className="text-fg underline underline-offset-2" href={routes.privacy}>
              privacy policy
            </Link>
            .
          </Text>
          {logInPrompt}
        </div>
      </AuthStep>
    );
  }

  if (step === "email") {
    return (
      <AuthStep stepKey="signup-email">
        <div className="flex flex-col gap-6" onKeyDown={enterAdvances(submitEmailStep)}>
          <BackButton label="back to sign up" onClick={() => goBack("choice")} />
          <AuthHeading subtitle="we'll send a link to confirm it." title="what's your email?" />
          <AuthEmailField
            error={form.formState.errors.email?.message}
            label="work email"
            {...form.register("email")}
          />
          <Button className="w-full" onClick={submitEmailStep} size="lg">
            continue
          </Button>
          {logInPrompt}
        </div>
      </AuthStep>
    );
  }

  if (step === "profile") {
    return (
      <AuthStep stepKey="signup-profile">
        <div className="flex flex-col gap-6" onKeyDown={enterAdvances(submitProfileStep)}>
          {emailLocked ? null : (
            <BackButton label="back to email" onClick={() => goBack("email")} />
          )}

          <AuthHeading
            subtitle={
              emailLocked ? (
                <>
                  you&apos;re joining as <strong className="font-medium text-fg">{email}</strong>.
                </>
              ) : undefined
            }
            title="set up your profile"
          />

          <div className="flex flex-col gap-4">
            <AuthField
              autoComplete="name"
              error={form.formState.errors.name?.message}
              label="full name"
              placeholder="Ada Lovelace"
              type="text"
              {...form.register("name")}
            />
            <AuthField
              autoComplete="new-password"
              error={form.formState.errors.password?.message}
              label="password"
              placeholder="at least 8 characters"
              type="password"
              {...form.register("password")}
            />
          </div>
          <Button className="w-full" onClick={submitProfileStep} size="lg">
            continue
          </Button>
        </div>
      </AuthStep>
    );
  }

  if (step === "review") {
    return (
      <AuthStep autoFocus={false} stepKey="signup-review">
        <div className="flex flex-col gap-6">
          <BackButton label="back to profile" onClick={() => goBack("profile")} />

          <AuthHeading
            subtitle={
              <>
                you&apos;re creating an account for{" "}
                <strong className="font-medium text-fg">{email}</strong>.
              </>
            }
            title="review & accept"
          />

          <div className="flex flex-col gap-4">
            <label
              className={cn(
                "flex cursor-pointer items-start gap-3 rounded-md inset-ring inset-ring-border",
                "bg-bg-elevated p-3.5",
              )}
            >
              <input
                className="mt-0.5 size-4 accent-accent"
                type="checkbox"
                {...form.register("terms")}
              />
              <span className="text-sm leading-relaxed text-fg-muted">
                I agree to the{" "}
                <Link className="text-fg underline underline-offset-2" href={routes.terms}>
                  Terms of Service
                </Link>{" "}
                and{" "}
                <Link className="text-fg underline underline-offset-2" href={routes.privacy}>
                  Privacy Policy
                </Link>
                .
              </span>
            </label>

            <TurnstileWidget onError={onTurnstileError} onToken={onTurnstileToken} />

            <Button
              className="w-full"
              disabled={!acceptedTerms || turnstileToken === null || isSubmitting}
              onClick={submitSignup}
              size="lg"
            >
              {isSubmitting ? "creating account…" : "create account"}
            </Button>
          </div>
        </div>

        <AuthError message={error} />
      </AuthStep>
    );
  }

  return (
    <AuthStep autoFocus={false} stepKey="signup-success">
      <div className="flex flex-col gap-6">
        {emailLocked ? null : <BackButton label="back to email" onClick={() => goBack("email")} />}

        <AuthBadgeIcon kind="mail-open" />

        <AuthHeading
          subtitle={
            <>
              we sent a verification link to{" "}
              <strong className="font-medium text-fg">{email}</strong>. confirm it to finish setting
              up.
            </>
          }
          title="check your inbox"
        />

        <div className="flex flex-col gap-2">
          <Button className="w-full" color="neutral" href={redirectTo} size="lg" variant="outline">
            continue
          </Button>
          <ResendVerificationCaption resendVerification={resendVerification} />
        </div>
      </div>
    </AuthStep>
  );
}
