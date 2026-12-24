import { Text } from "react-email";
import { BaseEmailLayout } from "../BaseEmailLayout.js";
import { EmailButton } from "../EmailButton.js";
import { heading, paragraph } from "../styles.js";

export { CDN_URL_TOKEN } from "../BaseEmailLayout.js";

export const APP_URL_TOKEN = "{{appUrl}}";
export const BILLING_URL_TOKEN = "{{billingUrl}}";
export const TEAM_NAME_TOKEN = "{{teamName}}";
export const PLAN_TOKEN = "{{plan}}";
export const CURRENT_PLAN_TOKEN = "{{currentPlan}}";
export const DATE_TOKEN = "{{date}}";

export function PlanDowngradeDropped(): React.ReactElement {
  return (
    <BaseEmailLayout
      footerLinkHref={APP_URL_TOKEN}
      footerLinkLabel="huglead.example"
      preview="Your scheduled downgrade didn't apply."
    >
      <Text style={heading}>Your downgrade to {PLAN_TOKEN} didn&apos;t apply</Text>

      <Text style={paragraph}>
        On {DATE_TOKEN}, team {TEAM_NAME_TOKEN} had more members than {PLAN_TOKEN} includes, so it
        stays on {CURRENT_PLAN_TOKEN} at the {CURRENT_PLAN_TOKEN} price.
      </Text>

      <Text style={paragraph}>
        To downgrade, fit the team within {PLAN_TOKEN}&apos;s limits and schedule it again on the
        billing page.
      </Text>

      <EmailButton href={BILLING_URL_TOKEN} label="Open billing" />
    </BaseEmailLayout>
  );
}

export default PlanDowngradeDropped;
