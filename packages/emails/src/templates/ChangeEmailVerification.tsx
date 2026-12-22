import { Link, Text } from "react-email";
import { BaseEmailLayout } from "../BaseEmailLayout.js";
import { button, heading, paragraph } from "../styles.js";

export { CDN_URL_TOKEN } from "../BaseEmailLayout.js";

export const APP_URL_TOKEN = "{{appUrl}}";
export const VERIFY_URL_TOKEN = "{{verifyUrl}}";

export function ChangeEmailVerification(): React.ReactElement {
  return (
    <BaseEmailLayout
      footerLinkHref={APP_URL_TOKEN}
      footerLinkLabel="automark.example"
      preview="confirm your new email address for automark"
    >
      <Text style={heading}>confirm your new email</Text>

      <Text style={paragraph}>
        you requested to change the email on your automark account to this address. click the button
        below to confirm the change.
      </Text>

      <Text style={paragraph}>
        <Link href={VERIFY_URL_TOKEN} style={button}>
          confirm new email
        </Link>
      </Text>

      <Text style={paragraph}>
        if you didn&apos;t request this, you can safely ignore this email — your email won&apos;t
        change unless you click the button above.
      </Text>
    </BaseEmailLayout>
  );
}

export default ChangeEmailVerification;
