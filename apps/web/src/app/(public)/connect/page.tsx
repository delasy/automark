import { routes } from "@huglead/shared/constants";
import { Button, Text } from "@huglead/ui";
import type { Metadata } from "next";
import { ConnectAssistantBlock } from "../../../components/connect/ConnectAssistantBlock";
import { ConnectClosing } from "../../../components/connect/ConnectClosing";
import { ConnectHeader } from "../../../components/connect/ConnectHeader";
import { MinimalPageShell } from "../../../components/layouts/MinimalPageShell";
import { SiteHeaderAuthButtons } from "../../../components/layouts/SiteHeaderAuthButtons";
import { SiteHeaderMenuLogin } from "../../../components/layouts/SiteHeaderMenuLogin";
import { VisitorSwitch } from "../../../components/layouts/VisitorSwitch";
import { MarketingSplitBlock } from "../../../components/marketing/MarketingSplitBlock";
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
      className="max-w-240 pt-6 pb-12 md:pt-16 md:pb-20"
      currentPath={routes.connect}
      headerActions={
        <VisitorSwitch signedIn={<AccountButton />} signedOut={<SiteHeaderAuthButtons />} />
      }
      headerMenuActions={<VisitorSwitch signedIn={null} signedOut={<SiteHeaderMenuLogin />} />}
    >
      <ConnectHeader />

      {CONNECT_ASSISTANTS.map((assistant) => (
        <ConnectAssistantBlock assistant={assistant} key={assistant.id} />
      ))}

      <MarketingSplitBlock id="another-assistant" name="Another assistant">
        <Text className="text-base/6 md:mt-1">
          Any assistant that accepts remote MCP servers with OAuth can use this URL.
        </Text>
      </MarketingSplitBlock>

      <ConnectClosing />
    </MinimalPageShell>
  );
}
