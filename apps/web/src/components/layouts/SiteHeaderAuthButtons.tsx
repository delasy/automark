import { routes } from "@automark/shared/constants";
import { Button } from "@automark/ui";
import { LOGIN_CTA_LABEL, SIGNUP_CTA_LABEL } from "../../content/marketing-copy";
import { analyticsCtaAttributes } from "../../lib/analytics-cta";
import { marketingPhoneTargetClassName } from "../marketing/marketing-layout.constant";

export function SiteHeaderAuthButtons() {
  return (
    <>
      <Button
        className={marketingPhoneTargetClassName}
        color="strong"
        cta
        href={routes.login}
        size="sm"
        variant="plain"
      >
        {LOGIN_CTA_LABEL}
      </Button>
      <Button
        className={marketingPhoneTargetClassName}
        cta
        href={routes.signup}
        size="sm"
        {...analyticsCtaAttributes({ cta: "start_trial", location: "landing_header" })}
      >
        {SIGNUP_CTA_LABEL}
      </Button>
    </>
  );
}
