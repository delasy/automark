import { Link, Text } from "react-email";
import { BaseEmailLayout } from "../BaseEmailLayout.js";
import { button, heading, paragraph } from "../styles.js";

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
      footerLinkLabel="automark.example"
      preview="your scheduled downgrade didn't apply"
    >
      <Text style={heading}>your downgrade to {PLAN_TOKEN} didn&apos;t apply</Text>

      <Text style={paragraph}>
        on {DATE_TOKEN}, team {TEAM_NAME_TOKEN} had more members than {PLAN_TOKEN} includes, so it
        stays on {CURRENT_PLAN_TOKEN} at the {CURRENT_PLAN_TOKEN} price.
      </Text>

      <Text style={paragraph}>
        to downgrade, fit the team within {PLAN_TOKEN}&apos;s limits and schedule it again on the
        billing page.
      </Text>

      <Text style={paragraph}>
        <Link href={BILLING_URL_TOKEN} style={button}>
          open billing
        </Link>
      </Text>
    </BaseEmailLayout>
  );
}

export default PlanDowngradeDropped;
