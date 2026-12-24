import { Text } from "react-email";
import { BaseEmailLayout } from "../BaseEmailLayout.js";
import { EmailButton } from "../EmailButton.js";
import { heading, note, paragraph } from "../styles.js";

export { CDN_URL_TOKEN } from "../BaseEmailLayout.js";

export const APP_URL_TOKEN = "{{appUrl}}";
export const LOGIN_URL_TOKEN = "{{loginUrl}}";

export function MagicLink(): React.ReactElement {
  return (
    <BaseEmailLayout
      footerLinkHref={APP_URL_TOKEN}
      footerLinkLabel="huglead.example"
      preview="Your Huglead login link."
    >
      <Text style={heading}>Log in to Huglead</Text>

      <Text style={paragraph}>
        Click the button below to log in to your Huglead account. This link will expire shortly and
        can only be used once.
      </Text>

      <EmailButton href={LOGIN_URL_TOKEN} label="Log in" />

      <Text style={note}>
        If you didn&apos;t request this, you can safely ignore this email. No one can log in without
        the link above.
      </Text>
    </BaseEmailLayout>
  );
}

export default MagicLink;
