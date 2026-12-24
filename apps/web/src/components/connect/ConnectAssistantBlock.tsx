import { cn, Text } from "@huglead/ui";
import type { ConnectAssistant } from "../../content/connect-assistants";
import { MarketingSplitBlock } from "../marketing/MarketingSplitBlock";
import { ConnectMarkdown, NewTabAnchor } from "./ConnectMarkdown";

interface ConnectAssistantBlockProps {
  assistant: ConnectAssistant;
}

const asideClassName = cn("text-sm/5.5 text-fg-muted");

export function ConnectAssistantBlock({ assistant }: Readonly<ConnectAssistantBlockProps>) {
  const { guide, id, limits, name, note, steps } = assistant;

  return (
    <MarketingSplitBlock
      aside={<ConnectMarkdown className={asideClassName}>{limits}</ConnectMarkdown>}
      id={id}
      name={name}
    >
      <ConnectMarkdown className="[&_ol]:my-0">{steps}</ConnectMarkdown>
      {note === undefined ? null : (
        <ConnectMarkdown className={asideClassName}>{note}</ConnectMarkdown>
      )}
      <Text>
        <NewTabAnchor href={guide.url}>{guide.label}</NewTabAnchor>
      </Text>
    </MarketingSplitBlock>
  );
}
