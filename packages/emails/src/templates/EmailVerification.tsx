import { Text } from "react-email";
import { BaseEmailLayout } from "../BaseEmailLayout.js";
import { EmailButton } from "../EmailButton.js";
import { heading, note, paragraph } from "../styles.js";

export { CDN_URL_TOKEN } from "../BaseEmailLayout.js";

export const APP_URL_TOKEN = "{{appUrl}}";
export const VERIFY_URL_TOKEN = "{{verifyUrl}}";

export function EmailVerification(): React.ReactElement {
  return (
    <BaseEmailLayout
      footerLinkHref={APP_URL_TOKEN}
      footerLinkLabel="huglead.example"
      preview="Confirm your email address for Huglead."
    >
      <Text style={heading}>Confirm your email</Text>

      <Text style={paragraph}>
        Welcome to Huglead. Click the button below to confirm your email address and start using
        your account.
      </Text>

      <EmailButton href={VERIFY_URL_TOKEN} label="Confirm email" />

      <Text style={note}>
        If you didn&apos;t create a Huglead account, you can safely ignore this email.
      </Text>
    </BaseEmailLayout>
  );
}

export default EmailVerification;
