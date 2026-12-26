import { ArrowRightIcon } from "@heroicons/react/24/outline";
import { type AnalyticsCtaLocation, routes } from "@huglead/shared/constants";
import { Button } from "@huglead/ui";
import { LANDING_COPY } from "../../content/marketing-copy";
import { analyticsCtaAttributes } from "../../lib/analytics-cta";

interface LandingSignupButtonProps {
  className?: string;
  label?: string;
  location: AnalyticsCtaLocation;
  variant?: "marketing" | "marketing-night";
}

export function LandingSignupButton({
  className,
  label = LANDING_COPY.signupLabel,
  location,
  variant = "marketing",
}: Readonly<LandingSignupButtonProps>) {
  return (
    <Button
      className={className}
      href={routes.signup}
      size="marketing"
      variant={variant}
      {...analyticsCtaAttributes({ cta: "sign_up", location })}
    >
      {label}
      <ArrowRightIcon strokeWidth={2} />
    </Button>
  );
}
