import { Text } from "react-email";
import { BaseEmailLayout } from "../BaseEmailLayout.js";
import { SecurityContactParagraph } from "../SecurityContactParagraph.js";
import { heading, paragraph, strong } from "../styles.js";

export { CDN_URL_TOKEN } from "../BaseEmailLayout.js";
export { SUPPORT_EMAIL_TOKEN } from "../SecurityContactParagraph.js";

export const APP_URL_TOKEN = "{{appUrl}}";
export const NEW_EMAIL_TOKEN = "{{newEmail}}";

export function EmailChanged(): React.ReactElement {
  return (
    <BaseEmailLayout
      footerLinkHref={APP_URL_TOKEN}
      footerLinkLabel="huglead.example"
      preview="Your Huglead email was changed."
    >
      <Text style={heading}>Your email was changed</Text>

      <Text style={paragraph}>
        Your Huglead email was changed to <strong style={strong}>{NEW_EMAIL_TOKEN}</strong>. This
        address no longer signs in to your account. If this was you, no action is needed.
      </Text>

      <SecurityContactParagraph />
    </BaseEmailLayout>
  );
}

export default EmailChanged;
