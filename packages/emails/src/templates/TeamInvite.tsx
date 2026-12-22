import { Link, Text } from "react-email";
import { BaseEmailLayout } from "../BaseEmailLayout.js";
import { button, heading, paragraph } from "../styles.js";

export { CDN_URL_TOKEN } from "../BaseEmailLayout.js";

export const APP_URL_TOKEN = "{{appUrl}}";
export const ACCEPT_URL_TOKEN = "{{acceptUrl}}";
export const TEAM_NAME_TOKEN = "{{teamName}}";
export const INVITER_NAME_TOKEN = "{{inviterName}}";
export const ROLE_TOKEN = "{{role}}";

export function TeamInvite(): React.ReactElement {
  return (
    <BaseEmailLayout
      footerLinkHref={APP_URL_TOKEN}
      footerLinkLabel="automark.example"
      preview="you've been invited to a team on automark"
    >
      <Text style={heading}>you&apos;ve been invited to {TEAM_NAME_TOKEN}</Text>

      <Text style={paragraph}>
        {INVITER_NAME_TOKEN} invited you to join the {TEAM_NAME_TOKEN} team on automark as a{" "}
        {ROLE_TOKEN}. click the button below to accept the invitation and get started.
      </Text>

      <Text style={paragraph}>
        <Link href={ACCEPT_URL_TOKEN} style={button}>
          accept invitation
        </Link>
      </Text>

      <Text style={paragraph}>
        if you weren&apos;t expecting this invitation, you can safely ignore this email. this link
        expires in 7 days.
      </Text>
    </BaseEmailLayout>
  );
}

export default TeamInvite;
