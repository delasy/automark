import { SquaresPlusIcon } from "@heroicons/react/24/outline";
import { AntigravityLogo, ChatGptLogo, ClaudeLogo, GeminiLogo, GrokLogo } from "@huglead/ui";
import type { ReactElement } from "react";
import type { ConnectAssistantId } from "../../content/connect-assistants";

interface ConnectAssistantLogoProps {
  id: ConnectAssistantId;
}

const logos: Record<ConnectAssistantId, ReactElement> = {
  antigravity: <AntigravityLogo className="size-8.5" />,
  chatgpt: <ChatGptLogo className="size-14" />,
  claude: <ClaudeLogo className="size-7" />,
  gemini: <GeminiLogo className="size-7.5" />,
  grok: <GrokLogo className="size-6.5" />,
  other: <SquaresPlusIcon aria-hidden="true" className="size-7" />,
};

export function ConnectAssistantLogo({ id }: Readonly<ConnectAssistantLogoProps>) {
  return <span className="flex size-7 items-center justify-center *:shrink-0">{logos[id]}</span>;
}
