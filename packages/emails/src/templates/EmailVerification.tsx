import { Link, Text } from "react-email";
import { BaseEmailLayout } from "../BaseEmailLayout.js";
import { button, heading, paragraph } from "../styles.js";

export { CDN_URL_TOKEN } from "../BaseEmailLayout.js";

export const APP_URL_TOKEN = "{{appUrl}}";
export const VERIFY_URL_TOKEN = "{{verifyUrl}}";

export function EmailVerification(): React.ReactElement {
  return (
    <BaseEmailLayout
      footerLinkHref={APP_URL_TOKEN}
      footerLinkLabel="huglead.example"
      preview="confirm your email address for huglead"
    >
      <Text style={heading}>confirm your email</Text>

      <Text style={paragraph}>
        welcome to huglead. click the button below to confirm your email address and start using
        your account.
      </Text>

      <Text style={paragraph}>
        <Link href={VERIFY_URL_TOKEN} style={button}>
          confirm email
        </Link>
      </Text>

      <Text style={paragraph}>
        if you didn&apos;t create a huglead account, you can safely ignore this email.
      </Text>
    </BaseEmailLayout>
  );
}

export default EmailVerification;
