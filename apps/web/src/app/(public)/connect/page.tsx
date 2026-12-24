import { routes } from "@huglead/shared/constants";
import { Button, Text } from "@huglead/ui";
import type { Metadata } from "next";
import { ConnectAssistantBlock } from "../../../components/connect/ConnectAssistantBlock";
import { ConnectClosing } from "../../../components/connect/ConnectClosing";
import { ConnectHeader } from "../../../components/connect/ConnectHeader";
import { MinimalPageShell } from "../../../components/layouts/MinimalPageShell";
import { SiteHeaderAuthButtons } from "../../../components/layouts/SiteHeaderAuthButtons";
import { VisitorSwitch } from "../../../components/layouts/VisitorSwitch";
import { marketingPhoneTargetClassName } from "../../../components/marketing/marketing-layout.constant";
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
    <Button
      className={marketingPhoneTargetClassName}
      color="neutral"
      cta
      href={routes.account}
      size="sm"
      variant="outline"
    >
      Account
    </Button>
  );
}

export default function ConnectPage() {
  return (
    <MinimalPageShell
      currentPath={routes.connect}
      headerActions={
        <VisitorSwitch signedIn={<AccountButton />} signedOut={<SiteHeaderAuthButtons />} />
      }
      maxWidthClass="max-w-5xl"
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
