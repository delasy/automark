import { routes } from "@huglead/shared/constants";
import { Button, Heading, Text } from "@huglead/ui";
import { SIGNUP_CTA_LABEL } from "../../content/marketing-copy";
import { PLAN_MONTHLY_PRICE } from "../../content/plan-price";
import { analyticsCtaAttributes } from "../../lib/analytics-cta";
import { BluePanel } from "../BluePanel";
import { VisitorSwitch } from "../layouts/VisitorSwitch";

const HEADING_ID = "after-connecting-heading";

export function ConnectClosing() {
  return (
    <BluePanel
      aria-labelledby={HEADING_ID}
      className="px-5 py-6 md:px-9 md:py-8.5"
      id="after-connecting"
      peaksClassName="h-31.25 w-62.5 opacity-40 md:h-57.5 md:max-h-full md:w-auto xl:opacity-100"
    >
      <Heading
        className="text-heading-26 tracking-display text-accent-fg md:text-3xl/9"
        id={HEADING_ID}
        level={2}
      >
        After connecting
      </Heading>

      <Text className="mt-3.5 flex flex-wrap items-center gap-2.5 text-base/5.5 tracking-snug text-accent-fg">
        Then ask it:{" "}
        <span className="rounded-card rounded-bl-sm bg-bg px-3.75 py-2 text-card/5.5 font-medium tracking-body text-fg">
          Set up Huglead for yourwebsite.com.
        </span>
      </Text>

      <VisitorSwitch
        signedIn={null}
        signedOut={
          <div className="mt-6.5 flex items-center gap-4">
            <Button
              className="px-6"
              href={routes.signup}
              size="lg"
              variant="inverse"
              {...analyticsCtaAttributes({ cta: "sign_up", location: "connect_page" })}
            >
              {SIGNUP_CTA_LABEL}
            </Button>
            <Text className="text-card/5.5 font-medium text-accent-fg">{PLAN_MONTHLY_PRICE}</Text>
          </div>
        }
      />
    </BluePanel>
  );
}
