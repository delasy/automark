import { Link, Text } from "react-email";
import { BaseEmailLayout } from "../BaseEmailLayout.js";
import { button, heading, paragraph } from "../styles.js";

export { CDN_URL_TOKEN } from "../BaseEmailLayout.js";

export const APP_URL_TOKEN = "{{appUrl}}";
export const RESET_URL_TOKEN = "{{resetUrl}}";

export function PasswordReset(): React.ReactElement {
  return (
    <BaseEmailLayout
      footerLinkHref={APP_URL_TOKEN}
      footerLinkLabel="automark.example"
      preview="reset your automark password"
    >
      <Text style={heading}>reset your password</Text>

      <Text style={paragraph}>
        we received a request to reset the password for your automark account. click the button
        below to choose a new password.
      </Text>

      <Text style={paragraph}>
        <Link href={RESET_URL_TOKEN} style={button}>
          reset password
        </Link>
      </Text>

      <Text style={paragraph}>
        if you didn&apos;t request this, you can safely ignore this email — your password won&apos;t
        change unless you click the button above.
      </Text>
    </BaseEmailLayout>
  );
}

export default PasswordReset;
