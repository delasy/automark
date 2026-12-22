import { Text } from "react-email";
import { BaseEmailLayout } from "../BaseEmailLayout.js";
import { SecurityContactParagraph } from "../SecurityContactParagraph.js";
import { heading, paragraph } from "../styles.js";

export { CDN_URL_TOKEN } from "../BaseEmailLayout.js";
export { SUPPORT_EMAIL_TOKEN } from "../SecurityContactParagraph.js";

export const APP_URL_TOKEN = "{{appUrl}}";
export const NEW_EMAIL_TOKEN = "{{newEmail}}";

export function EmailChanged(): React.ReactElement {
  return (
    <BaseEmailLayout
      footerLinkHref={APP_URL_TOKEN}
      footerLinkLabel="automark.example"
      preview="your automark email was changed"
    >
      <Text style={heading}>your email was changed</Text>

      <Text style={paragraph}>
        your automark email was changed to {NEW_EMAIL_TOKEN}. this address no longer signs in to
        your account. if this was you, no action is needed.
      </Text>

      <SecurityContactParagraph />
    </BaseEmailLayout>
  );
}

export default EmailChanged;
