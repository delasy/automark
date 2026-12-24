import { Text } from "react-email";
import { BaseEmailLayout } from "../BaseEmailLayout.js";
import { EmailButton } from "../EmailButton.js";
import { heading, note, paragraph } from "../styles.js";

export { CDN_URL_TOKEN } from "../BaseEmailLayout.js";

export const APP_URL_TOKEN = "{{appUrl}}";
export const VERIFY_URL_TOKEN = "{{verifyUrl}}";

export function ChangeEmailVerification(): React.ReactElement {
  return (
    <BaseEmailLayout
      footerLinkHref={APP_URL_TOKEN}
      footerLinkLabel="huglead.example"
      preview="Confirm your new email address for Huglead."
    >
      <Text style={heading}>Confirm your new email</Text>

      <Text style={paragraph}>
        You requested to change the email on your Huglead account to this address. Click the button
        below to confirm the change.
      </Text>

      <EmailButton href={VERIFY_URL_TOKEN} label="Confirm new email" />

      <Text style={note}>
        If you didn&apos;t request this, you can safely ignore this email. Your email won&apos;t
        change unless you click the button above.
      </Text>
    </BaseEmailLayout>
  );
}

export default ChangeEmailVerification;
