import { ArrowUpRightIcon } from "@heroicons/react/24/outline";
import { cn, Text } from "@huglead/ui";
import type { ConnectAssistant } from "../../content/connect-assistants";
import { ConnectMarkdown, NewTabAnchor } from "./ConnectMarkdown";
import { ConnectPanel } from "./ConnectPanel";

interface ConnectAssistantBlockProps {
  assistant: ConnectAssistant;
}

const stepsClassName = cn(
  "[&_ol]:my-0 [&_ol]:list-[''] [&_ol]:pl-0 [&_ol]:[counter-reset:step]",
  "[&_ol>li]:relative [&_ol>li]:my-0 [&_ol>li]:pl-9.25 [&_ol>li]:[counter-increment:step]",
  "[&_ol>li+li]:mt-2.75",
  "[&_ol>li]:before:absolute [&_ol>li]:before:top-0 [&_ol>li]:before:left-0",
  "[&_ol>li]:before:flex [&_ol>li]:before:size-6 [&_ol>li]:before:items-center",
  "[&_ol>li]:before:justify-center [&_ol>li]:before:rounded-chip [&_ol>li]:before:bg-accent-tint",
  "[&_ol>li]:before:text-dense/none [&_ol>li]:before:font-semibold",
  "[&_ol>li]:before:text-accent-ink [&_ol>li]:before:tabular-nums",
  "[&_ol>li]:before:content-[counter(step)]",
);

const asideClassName = cn("text-row/5.5 text-fg-muted [&_p]:my-1.5");

export function ConnectAssistantBlock({ assistant }: Readonly<ConnectAssistantBlockProps>) {
  const { guide, id, limits, name, note, steps } = assistant;

  return (
    <ConnectPanel
      aside={<ConnectMarkdown className={cn(asideClassName, "mt-1.5")}>{limits}</ConnectMarkdown>}
      id={id}
      name={name}
    >
      <ConnectMarkdown className={stepsClassName}>{steps}</ConnectMarkdown>
      {note === undefined ? null : (
        <ConnectMarkdown className={cn(asideClassName, "mt-4")}>{note}</ConnectMarkdown>
      )}
      <Text className="mt-4.5 text-row/5.25">
        <NewTabAnchor href={guide.url}>
          {guide.label}
          <ArrowUpRightIcon aria-hidden="true" className="ml-1.25 inline size-3.5 align-[-2px]" />
        </NewTabAnchor>
      </Text>
    </ConnectPanel>
  );
}
