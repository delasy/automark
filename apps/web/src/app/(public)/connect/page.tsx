import { routes } from "@huglead/shared/constants";
import { Button, Text } from "@huglead/ui";
import type { Metadata } from "next";
import { ConnectAssistantBlock } from "../../../components/connect/ConnectAssistantBlock";
import { ConnectClosing } from "../../../components/connect/ConnectClosing";
import { ConnectHeader } from "../../../components/connect/ConnectHeader";
import { ConnectPanel } from "../../../components/connect/ConnectPanel";
import { MinimalPageShell } from "../../../components/layouts/MinimalPageShell";
import { SiteHeaderAuthButtons } from "../../../components/layouts/SiteHeaderAuthButtons";
import { SiteHeaderMenuLogin } from "../../../components/layouts/SiteHeaderMenuLogin";
import { VisitorSwitch } from "../../../components/layouts/VisitorSwitch";
import { CONNECT_ASSISTANTS } from "../../../content/connect-assistants";
import { CONNECT_COPY } from "../../../content/marketing-copy";
import { canonicalPageMetadata } from "../../../lib/site-url";

export const metadata: Metadata = {
  title: CONNECT_COPY.title,
  description: CONNECT_COPY.description,
  ...canonicalPageMetadata(routes.connect),
};

function AccountButton() {
  return (
    <Button color="neutral" href={routes.account} variant="outline">
      Account
    </Button>
  );
}

export default function ConnectPage() {
  return (
    <MinimalPageShell
      className="max-w-240 pt-6 pb-14 md:pt-14.5 md:pb-18"
      currentPath={routes.connect}
      headerActions={
        <VisitorSwitch signedIn={<AccountButton />} signedOut={<SiteHeaderAuthButtons />} />
      }
      headerMenuActions={<VisitorSwitch signedIn={null} signedOut={<SiteHeaderMenuLogin />} />}
    >
      <ConnectHeader />

      <div className="flex flex-col gap-3.5">
        {CONNECT_ASSISTANTS.map((assistant) => (
          <ConnectAssistantBlock assistant={assistant} key={assistant.id} />
        ))}

        <ConnectPanel id="another-assistant" name="Another assistant" quiet>
          <Text className="text-prose/5.5 text-fg-soft">
            Any assistant that accepts remote MCP servers with OAuth can use this URL.
          </Text>
        </ConnectPanel>

        <ConnectClosing />
      </div>
    </MinimalPageShell>
  );
}
