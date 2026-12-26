import { cn, TabsList, TabsPanel, TabsTab } from "@huglead/ui";
import type { ReactNode } from "react";
import { CONNECT_ASSISTANTS, DEFAULT_CONNECT_ASSISTANT } from "../../content/connect-assistants";
import { marketingSurfaceClassName } from "../marketing/marketing-surface.constant";
import { ConnectAssistantLogo } from "./ConnectAssistantLogo";
import { ConnectAssistantSteps } from "./ConnectAssistantSteps";
import { ConnectTabs } from "./ConnectTabs";

const ASSISTANT_IDS = CONNECT_ASSISTANTS.map(({ id }) => id);

interface ConnectCardProps {
  prompt?: ReactNode;
}

export function ConnectCard({ prompt }: Readonly<ConnectCardProps>) {
  return (
    <ConnectTabs
      className={cn(marketingSurfaceClassName, "w-full")}
      defaultId={DEFAULT_CONNECT_ASSISTANT}
      ids={ASSISTANT_IDS}
    >
      <TabsList aria-label="Assistants" className="border-b border-border p-2.5 sm:p-3">
        {CONNECT_ASSISTANTS.map(({ id, name }) => (
          <TabsTab key={id} value={id}>
            <ConnectAssistantLogo id={id} />
            {name}
          </TabsTab>
        ))}
      </TabsList>

      {CONNECT_ASSISTANTS.map((assistant) => (
        <TabsPanel
          className="px-4 pt-5 pb-5.5 sm:px-7 sm:pt-6 sm:pb-7"
          keepMounted
          key={assistant.id}
          value={assistant.id}
        >
          <ConnectAssistantSteps assistant={assistant} prompt={prompt} />
        </TabsPanel>
      ))}
    </ConnectTabs>
  );
}
