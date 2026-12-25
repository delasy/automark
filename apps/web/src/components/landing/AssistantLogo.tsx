import { AntigravityLogo, ChatGptLogo, ClaudeLogo, cn, GeminiLogo, GrokMark } from "@huglead/ui";
import type { ReactElement } from "react";
import type { ConnectAssistantId } from "../../content/connect-assistants";

export type LandingAssistantId = Exclude<ConnectAssistantId, "other">;

interface AssistantLogoProps {
  className?: string;
  id: LandingAssistantId;
}

const logos: Record<LandingAssistantId, ReactElement> = {
  antigravity: <AntigravityLogo className="size-[117%]" />,
  chatgpt: <ChatGptLogo className="size-[200%]" />,
  claude: <ClaudeLogo className="size-full" />,
  gemini: <GeminiLogo className="size-full" />,
  grok: <GrokMark className="size-full" />,
};

/** An assistant's mark without a tile, drawn to the edges of the box `className` sizes. */
export function AssistantLogo({ className, id }: Readonly<AssistantLogoProps>) {
  return (
    <span
      aria-hidden="true"
      className={cn("flex shrink-0 items-center justify-center *:shrink-0", className)}
    >
      {logos[id]}
    </span>
  );
}
