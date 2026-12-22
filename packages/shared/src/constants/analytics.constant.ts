import type { TeamSubscriptionStatus } from "@automark/storage-values";
import type { BillingInterval, TeamPlanKey } from "./plan.constant.js";
import type { OnboardingStep, SignupStep } from "./route.constant.js";

export const posthogConfig = {
  API_PATH: "/rx",
  ASSETS_HOST: "eu-assets.i.posthog.com",
  ASSET_PATH_PREFIXES: ["/static/", "/array/"],
  CAPTURE_PAGEVIEW: { path: true, search: true },
  INGEST_HOST: "eu.i.posthog.com",
  UI_HOST: "https://eu.posthog.com",
} as const;

export const analyticsEvents = {
  checkoutClosed: "checkout_closed",
  checkoutCompleted: "checkout_completed",
  checkoutError: "checkout_error",
  checkoutLoaded: "checkout_loaded",
  checkoutPaymentFailed: "checkout_payment_failed",
  checkoutPaymentInitiated: "checkout_payment_initiated",
  ctaClicked: "cta_clicked",
  emailVerificationViewed: "email_verification_viewed",
  onboardingCompleted: "onboarding_completed",
  onboardingPlanSelected: "onboarding_plan_selected",
  onboardingStepViewed: "onboarding_step_viewed",
  signupCompleted: "signup_completed",
  signupFailed: "signup_failed",
  signupMethodSelected: "signup_method_selected",
  signupStepViewed: "signup_step_viewed",
} as const;

export type AnalyticsEventName = (typeof analyticsEvents)[keyof typeof analyticsEvents];

export type CheckoutAnalyticsEventName = Extract<AnalyticsEventName, `checkout_${string}`>;

export const analyticsCtas = ["start_trial"] as const;

export type AnalyticsCta = (typeof analyticsCtas)[number];

export const analyticsCtaLocations = [
  "landing_header",
  "landing_hero",
  "pricing_plan_card",
] as const;

export type AnalyticsCtaLocation = (typeof analyticsCtaLocations)[number];

export type SignupMethod = "email" | "google";

export type AnalyticsSignupFailureReason = "email_taken" | "turnstile" | "generic";

export const paddleCheckoutAnalyticsEvents: ReadonlyMap<string, CheckoutAnalyticsEventName> =
  new Map([
    ["checkout.closed", analyticsEvents.checkoutClosed],
    ["checkout.completed", analyticsEvents.checkoutCompleted],
    ["checkout.error", analyticsEvents.checkoutError],
    ["checkout.failed", analyticsEvents.checkoutError],
    ["checkout.loaded", analyticsEvents.checkoutLoaded],
    ["checkout.payment.error", analyticsEvents.checkoutPaymentFailed],
    ["checkout.payment.failed", analyticsEvents.checkoutPaymentFailed],
    ["checkout.payment.initiated", analyticsEvents.checkoutPaymentInitiated],
  ]);

type NoAnalyticsProperties = Readonly<Record<string, never>>;

export interface CtaClickedProperties {
  cta: AnalyticsCta;
  location: AnalyticsCtaLocation;
  plan?: TeamPlanKey;
}

interface SignupProperties {
  invited: boolean;
}

interface SignupStepViewedProperties extends SignupProperties {
  step: SignupStep;
}

interface SignupMethodSelectedProperties extends SignupProperties {
  method: SignupMethod;
}

interface SignupFailedProperties extends SignupProperties {
  reason: AnalyticsSignupFailureReason;
}

interface SignupCompletedProperties extends SignupProperties {
  method: Extract<SignupMethod, "email">;
}

interface OnboardingStepViewedProperties {
  step: OnboardingStep;
  team_id: string | null;
}

interface OnboardingPlanProperties {
  plan: TeamPlanKey;
  team_id: string;
}

interface CheckoutProperties extends OnboardingPlanProperties {
  error_code?: string;
}

export interface AnalyticsEventProperties {
  [analyticsEvents.checkoutClosed]: CheckoutProperties;
  [analyticsEvents.checkoutCompleted]: CheckoutProperties;
  [analyticsEvents.checkoutError]: CheckoutProperties;
  [analyticsEvents.checkoutLoaded]: CheckoutProperties;
  [analyticsEvents.checkoutPaymentFailed]: CheckoutProperties;
  [analyticsEvents.checkoutPaymentInitiated]: CheckoutProperties;
  [analyticsEvents.ctaClicked]: CtaClickedProperties;
  [analyticsEvents.emailVerificationViewed]: NoAnalyticsProperties;
  [analyticsEvents.onboardingCompleted]: OnboardingPlanProperties;
  [analyticsEvents.onboardingPlanSelected]: OnboardingPlanProperties;
  [analyticsEvents.onboardingStepViewed]: OnboardingStepViewedProperties;
  [analyticsEvents.signupCompleted]: SignupCompletedProperties;
  [analyticsEvents.signupFailed]: SignupFailedProperties;
  [analyticsEvents.signupMethodSelected]: SignupMethodSelectedProperties;
  [analyticsEvents.signupStepViewed]: SignupStepViewedProperties;
}

export const serverAnalyticsEvents = {
  subscriptionCanceled: "subscription_canceled",
  subscriptionStarted: "subscription_started",
  trialConverted: "trial_converted",
  trialStarted: "trial_started",
  userSignedUp: "user_signed_up",
} as const;

export type ServerAnalyticsEventName =
  (typeof serverAnalyticsEvents)[keyof typeof serverAnalyticsEvents];

interface SignedUpPersonProperties {
  email: string;
  name: string;
}

interface UserSignedUpProperties {
  invited: boolean;
  method: SignupMethod;
  $set: SignedUpPersonProperties;
}

interface PlanPersonProperties<S extends TeamSubscriptionStatus> {
  plan: TeamPlanKey;
  subscription_status: S;
}

interface CanceledPersonProperties {
  subscription_status: Extract<TeamSubscriptionStatus, "canceled">;
}

interface SubscriptionProperties {
  plan: TeamPlanKey;
  billing_interval: BillingInterval;
  team_id: string;
}

interface TrialStartedProperties extends SubscriptionProperties {
  $set: PlanPersonProperties<"trialing">;
}

interface TrialConvertedProperties extends SubscriptionProperties {
  $set: PlanPersonProperties<"active">;
}

interface SubscriptionStartedProperties extends SubscriptionProperties {
  $set: PlanPersonProperties<"active">;
}

interface SubscriptionCanceledProperties extends SubscriptionProperties {
  previous_status: Exclude<TeamSubscriptionStatus, "canceled">;
  $set: CanceledPersonProperties;
}

export interface ServerAnalyticsEventProperties {
  [serverAnalyticsEvents.subscriptionCanceled]: SubscriptionCanceledProperties;
  [serverAnalyticsEvents.subscriptionStarted]: SubscriptionStartedProperties;
  [serverAnalyticsEvents.trialConverted]: TrialConvertedProperties;
  [serverAnalyticsEvents.trialStarted]: TrialStartedProperties;
  [serverAnalyticsEvents.userSignedUp]: UserSignedUpProperties;
}
