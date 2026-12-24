import { routes } from "@huglead/shared/constants";
import { Button, Text } from "@huglead/ui";
import { SIGNUP_CTA_LABEL } from "../../content/marketing-copy";
import { PLAN_MONTHLY_PRICE } from "../../content/plan-price";
import { analyticsCtaAttributes } from "../../lib/analytics-cta";
import { VisitorSwitch } from "../layouts/VisitorSwitch";
import { marketingPhoneTargetClassName } from "../marketing/marketing-layout.constant";
import { ConnectBlock } from "./ConnectBlock";

export function ConnectClosing() {
  return (
    <ConnectBlock id="after-connecting" name="After connecting">
      <Text className="text-base/6 md:mt-1">
        Then ask it: <em>Set up Huglead for</em> yourwebsite.com.
      </Text>

      <VisitorSwitch
        signedIn={null}
        signedOut={
          <div className="mt-4 flex items-center gap-4">
            <Button
              className={marketingPhoneTargetClassName}
              cta
              href={routes.signup}
              size="lg"
              {...analyticsCtaAttributes({ cta: "sign_up", location: "connect_page" })}
            >
              {SIGNUP_CTA_LABEL}
            </Button>
            <Text className="text-fg-muted">{PLAN_MONTHLY_PRICE}</Text>
          </div>
        }
      />
    </ConnectBlock>
  );
}
