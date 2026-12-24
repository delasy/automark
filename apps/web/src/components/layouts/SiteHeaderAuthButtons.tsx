import { routes } from "@huglead/shared/constants";
import { Button } from "@huglead/ui";
import { LOGIN_CTA_LABEL, SIGNUP_CTA_LABEL } from "../../content/marketing-copy";
import { analyticsCtaAttributes } from "../../lib/analytics-cta";

export function SiteHeaderAuthButtons() {
  return (
    <>
      <Button className="max-sm:hidden" color="neutral" href={routes.login} variant="plain">
        {LOGIN_CTA_LABEL}
      </Button>
      <Button
        href={routes.signup}
        {...analyticsCtaAttributes({ cta: "start_trial", location: "landing_header" })}
      >
        {SIGNUP_CTA_LABEL}
      </Button>
    </>
  );
}
