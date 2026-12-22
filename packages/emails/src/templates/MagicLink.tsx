import { Link, Text } from "react-email";
import { BaseEmailLayout } from "../BaseEmailLayout.js";
import { button, heading, paragraph } from "../styles.js";

export { CDN_URL_TOKEN } from "../BaseEmailLayout.js";

export const APP_URL_TOKEN = "{{appUrl}}";
export const LOGIN_URL_TOKEN = "{{loginUrl}}";

export function MagicLink(): React.ReactElement {
  return (
    <BaseEmailLayout
      footerLinkHref={APP_URL_TOKEN}
      footerLinkLabel="automark.example"
      preview="your automark login link"
    >
      <Text style={heading}>log in to automark</Text>

      <Text style={paragraph}>
        click the button below to log in to your automark account. this link will expire shortly and
        can only be used once.
      </Text>

      <Text style={paragraph}>
        <Link href={LOGIN_URL_TOKEN} style={button}>
          log in
        </Link>
      </Text>

      <Text style={paragraph}>
        if you didn&apos;t request this, you can safely ignore this email — no one can log in
        without the link above.
      </Text>
    </BaseEmailLayout>
  );
}

export default MagicLink;
