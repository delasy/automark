import { Text } from "react-email";
import { BaseEmailLayout } from "../BaseEmailLayout.js";
import { SecurityContactParagraph } from "../SecurityContactParagraph.js";
import { heading, paragraph } from "../styles.js";

export { CDN_URL_TOKEN } from "../BaseEmailLayout.js";
export { SUPPORT_EMAIL_TOKEN } from "../SecurityContactParagraph.js";

export const APP_URL_TOKEN = "{{appUrl}}";

export function PasswordChanged(): React.ReactElement {
  return (
    <BaseEmailLayout
      footerLinkHref={APP_URL_TOKEN}
      footerLinkLabel="automark.example"
      preview="your automark password was changed"
    >
      <Text style={heading}>your password was changed</Text>

      <Text style={paragraph}>
        the password for your automark account was just changed. if this was you, no action is
        needed.
      </Text>

      <SecurityContactParagraph />
    </BaseEmailLayout>
  );
}

export default PasswordChanged;
