import { Text } from "react-email";
import { BaseEmailLayout } from "../BaseEmailLayout.js";
import { EmailButton } from "../EmailButton.js";
import { heading, note, paragraph } from "../styles.js";

export { CDN_URL_TOKEN } from "../BaseEmailLayout.js";

export const APP_URL_TOKEN = "{{appUrl}}";
export const RESET_URL_TOKEN = "{{resetUrl}}";

export function PasswordReset(): React.ReactElement {
  return (
    <BaseEmailLayout
      footerLinkHref={APP_URL_TOKEN}
      footerLinkLabel="huglead.example"
      preview="Reset your Huglead password."
    >
      <Text style={heading}>Reset your password</Text>

      <Text style={paragraph}>
        We received a request to reset the password for your Huglead account. Click the button below
        to choose a new password.
      </Text>

      <EmailButton href={RESET_URL_TOKEN} label="Reset password" />

      <Text style={note}>
        If you didn&apos;t request this, you can safely ignore this email. Your password won&apos;t
        change unless you click the button above.
      </Text>
    </BaseEmailLayout>
  );
}

export default PasswordReset;
