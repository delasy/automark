import { routes } from "@huglead/shared/constants";
import { cn } from "@huglead/ui";
import {
  CONNECT_ASSISTANTS,
  type ConnectAssistant,
  OTHER_AGENT_PROMPT,
} from "../../content/connect-assistants";
import { LANDING_COPY } from "../../content/marketing-copy";
import { AssistantLogo, type LandingAssistantId } from "./AssistantLogo";
import { ConnectMenuButton } from "./ConnectMenuButton";

interface ConnectMenuProps {
  className?: string;
}

type MenuAssistant = ConnectAssistant & { id: LandingAssistantId };

function isMenuAssistant(assistant: ConnectAssistant): assistant is MenuAssistant {
  return assistant.id !== "other";
}

const MENU_ASSISTANTS = CONNECT_ASSISTANTS.filter(isMenuAssistant);

/** "Connect Huglead": a menu of the assistants' steps, and a prompt to copy for any other agent. */
export function ConnectMenu({ className }: Readonly<ConnectMenuProps>) {
  return (
    <ConnectMenuButton
      className={className}
      prompt={OTHER_AGENT_PROMPT}
      rows={MENU_ASSISTANTS.map(({ id, name }) => ({
        href: `${routes.connect}#${id}`,
        logo: <AssistantLogo className="size-5" id={id} />,
        name,
      }))}
    >
      <span aria-hidden="true" className="flex shrink-0">
        {MENU_ASSISTANTS.map(({ id }) => (
          <span
            className={cn(
              "flex size-6 items-center justify-center rounded-full border border-border bg-bg",
              "not-first:-ml-1",
            )}
            key={id}
          >
            <AssistantLogo className="size-3.5" id={id} />
          </span>
        ))}
      </span>
      {LANDING_COPY.connectLabel}
    </ConnectMenuButton>
  );
}
