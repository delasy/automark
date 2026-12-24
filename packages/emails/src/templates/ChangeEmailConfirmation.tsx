import { Text } from "react-email";
import { BaseEmailLayout } from "../BaseEmailLayout.js";
import { EmailButton } from "../EmailButton.js";
import { heading, note, paragraph, strong } from "../styles.js";

export { CDN_URL_TOKEN } from "../BaseEmailLayout.js";

export const APP_URL_TOKEN = "{{appUrl}}";
export const APPROVE_URL_TOKEN = "{{approveUrl}}";
export const NEW_EMAIL_TOKEN = "{{newEmail}}";

export function ChangeEmailConfirmation(): React.ReactElement {
  return (
    <BaseEmailLayout
      footerLinkHref={APP_URL_TOKEN}
      footerLinkLabel="huglead.example"
      preview="Approve the email change on your Huglead account."
    >
      <Text style={heading}>Approve your email change</Text>

      <Text style={paragraph}>
        We received a request to move your Huglead account from this address to{" "}
        <strong style={strong}>{NEW_EMAIL_TOKEN}</strong>. If that was you, click the button below
        to approve it. We&apos;ll then send a link to the new address to finish the change.
      </Text>

      <EmailButton href={APPROVE_URL_TOKEN} label="Approve email change" />

      <Text style={note}>
        If this wasn&apos;t you, ignore this email. Your email won&apos;t change unless you click
        the button above.
      </Text>
    </BaseEmailLayout>
  );
}

export default ChangeEmailConfirmation;
