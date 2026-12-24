import { routes } from "@huglead/shared/constants";
import { Link, Text } from "react-email";
import { BaseEmailLayout } from "../BaseEmailLayout.js";
import { SecurityContactParagraph } from "../SecurityContactParagraph.js";
import { heading, paragraph, textLink } from "../styles.js";

export { CDN_URL_TOKEN } from "../BaseEmailLayout.js";
export { SUPPORT_EMAIL_TOKEN } from "../SecurityContactParagraph.js";

export const APP_URL_TOKEN = "{{appUrl}}";

export function PasswordChanged(): React.ReactElement {
  return (
    <BaseEmailLayout
      footerLinkHref={APP_URL_TOKEN}
      footerLinkLabel="huglead.com"
      preview="Your Huglead password was changed."
    >
      <Text style={heading}>Your password was changed</Text>

      <Text style={paragraph}>
        The password for your Huglead account was just changed. Other devices were signed out and
        your assistants were disconnected. If this was you, you can{" "}
        <Link href={`${APP_URL_TOKEN}${routes.connect}`} style={textLink}>
          connect your assistants again
        </Link>
        .
      </Text>

      <SecurityContactParagraph />
    </BaseEmailLayout>
  );
}

export default PasswordChanged;
