import { Text } from "react-email";
import { BaseEmailLayout } from "../BaseEmailLayout.js";
import { EmailButton } from "../EmailButton.js";
import { heading, note, paragraph, strong } from "../styles.js";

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
      footerLinkLabel="huglead.example"
      preview="You've been invited to a team on Huglead."
    >
      <Text style={heading}>You&apos;ve been invited to {TEAM_NAME_TOKEN}</Text>

      <Text style={paragraph}>
        <strong style={strong}>{INVITER_NAME_TOKEN}</strong> invited you to join the{" "}
        <strong style={strong}>{TEAM_NAME_TOKEN}</strong> team on Huglead as {ROLE_TOKEN}. Click the
        button below to accept the invitation and get started.
      </Text>

      <EmailButton href={ACCEPT_URL_TOKEN} label="Accept invitation" />

      <Text style={note}>
        If you weren&apos;t expecting this invitation, you can safely ignore this email. This link
        expires in 7 days.
      </Text>
    </BaseEmailLayout>
  );
}

export default TeamInvite;
