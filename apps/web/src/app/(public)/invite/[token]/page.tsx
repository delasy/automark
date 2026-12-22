import { AcceptInvitePage } from "../../../../components/invites/AcceptInvitePage";
import { appPageMetadata } from "../../../../lib/app-metadata";

export const metadata = appPageMetadata;

export default async function InviteTokenPage({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  return <AcceptInvitePage token={token} />;
}
