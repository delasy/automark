import { ArrowUpRightIcon } from "@heroicons/react/24/outline";
import { MCP_URL } from "@huglead/shared/constants";
import { cn, Text } from "@huglead/ui";
import type { ReactNode } from "react";
import { type ConnectAssistant, FIRST_PROMPT } from "../../content/connect-assistants";
import { CopyField } from "../CopyField";
import { ConnectMarkdown, NewTabAnchor } from "./ConnectMarkdown";

interface ConnectAssistantStepsProps {
  assistant: ConnectAssistant;
  prompt?: ReactNode;
}

const stepClassName = cn(
  "relative pl-9.25 [counter-increment:step] before:absolute before:top-0 before:left-0",
  "before:flex before:size-6 before:items-center before:justify-center before:rounded-chip",
  "before:bg-accent-tint before:text-dense/none before:font-semibold before:text-accent-ink",
  "before:tabular-nums before:content-[counter(step)]",
);

const stepTextClassName = cn("text-prose/6 text-fg-soft");

const copyFieldClassName = cn("mt-2.5 max-w-100 max-sm:-ml-9.25");

const asideClassName = cn(
  "text-row/5.5 text-fg-muted [&_p]:my-1.5 [&_strong]:font-medium [&_strong]:text-fg-soft",
);

export function ConnectAssistantSteps({ assistant, prompt }: Readonly<ConnectAssistantStepsProps>) {
  const { firstPrompt = FIRST_PROMPT, guide, limits, note, steps } = assistant;

  return (
    <>
      <ConnectMarkdown className={asideClassName}>{limits}</ConnectMarkdown>

      <ol className="mt-5 flex list-[''] flex-col gap-3.5 [counter-reset:step]">
        {steps.map(({ showsUrl, text }) => (
          <li className={stepClassName} key={text}>
            <ConnectMarkdown className={stepTextClassName}>{text}</ConnectMarkdown>
            {showsUrl === true ? (
              <CopyField className={copyFieldClassName} subject="URL" text={MCP_URL} />
            ) : null}
          </li>
        ))}

        <li className={stepClassName}>
          <Text className={stepTextClassName}>Then ask it:</Text>
          <div className={copyFieldClassName}>
            {prompt ?? <CopyField subject="prompt" text={firstPrompt} variant="secondary" />}
          </div>
        </li>
      </ol>

      {note === undefined ? null : (
        <ConnectMarkdown className={cn(asideClassName, "mt-5")}>{note}</ConnectMarkdown>
      )}

      {guide === undefined ? null : (
        <Text className="mt-4.5 text-row/5.25">
          <NewTabAnchor href={guide.url}>
            {guide.label}
            <ArrowUpRightIcon aria-hidden="true" className="ml-1.25 inline size-3.5 align-[-2px]" />
          </NewTabAnchor>
        </Text>
      )}
    </>
  );
}
