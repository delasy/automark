import { Link, Text } from "react-email";
import { BaseEmailLayout } from "../BaseEmailLayout.js";
import { button, heading, paragraph } from "../styles.js";

export { CDN_URL_TOKEN } from "../BaseEmailLayout.js";

export const APP_URL_TOKEN = "{{appUrl}}";
export const APPROVE_URL_TOKEN = "{{approveUrl}}";
export const NEW_EMAIL_TOKEN = "{{newEmail}}";

export function ChangeEmailConfirmation(): React.ReactElement {
  return (
    <BaseEmailLayout
      footerLinkHref={APP_URL_TOKEN}
      footerLinkLabel="automark.example"
      preview="approve the email change on your automark account"
    >
      <Text style={heading}>approve your email change</Text>

      <Text style={paragraph}>
        we received a request to move your automark account from this address to {NEW_EMAIL_TOKEN}.
        if that was you, click the button below to approve it. we&apos;ll then send a link to{" "}
        {NEW_EMAIL_TOKEN} to finish the change.
      </Text>

      <Text style={paragraph}>
        <Link href={APPROVE_URL_TOKEN} style={button}>
          approve email change
        </Link>
      </Text>

      <Text style={paragraph}>
        if this wasn&apos;t you, ignore this email. your email won&apos;t change unless you click
        the button above.
      </Text>
    </BaseEmailLayout>
  );
}

export default ChangeEmailConfirmation;
