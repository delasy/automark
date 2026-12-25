"use client";

import { ArrowTopRightOnSquareIcon } from "@heroicons/react/24/outline";
import type { LeadSignalDto } from "@huglead/shared/dtos";
import { Button, cn, Link, Text } from "@huglead/ui";
import { useState } from "react";
import { useTruncatedText } from "../../hooks/useTruncatedText";
import { signalLabel, sourceLinkLabel, UNKNOWN } from "../../lib/lead-labels";
import { HumanDate } from "../HumanDate";
import { LeadPanelSection } from "./LeadPanelSection";

interface LeadSignalsProps {
  signals: LeadSignalDto[];
}

interface SignalTextProps {
  text: string;
}

function SignalText({ text }: Readonly<SignalTextProps>) {
  const [expanded, setExpanded] = useState(false);
  const { ref, truncated } = useTruncatedText<HTMLDivElement>(text, expanded);

  return (
    <div className="mt-1.5" ref={ref}>
      <Text
        className={cn(
          "wrap-anywhere whitespace-pre-line text-fg-soft",
          expanded ? "" : "line-clamp-4",
        )}
        data-truncates="lines"
      >
        {text}
      </Text>
      {truncated ? (
        <Button
          aria-expanded={expanded}
          className="mt-1"
          onClick={() => setExpanded(!expanded)}
          size="sm"
          variant="link"
        >
          {expanded ? "Show less" : "Show more"}
        </Button>
      ) : null}
    </div>
  );
}

function SignalItem({ kind, postedAt, source, text, url }: Readonly<LeadSignalDto>) {
  return (
    <li className="border-t border-border pt-4 first:border-t-0 first:pt-0">
      <div className="flex items-baseline justify-between gap-3">
        <Text className="font-medium">{signalLabel({ kind, source })}</Text>
        <Text as="span" className="shrink-0 text-dense/4.75 text-fg-muted">
          <HumanDate format="past" value={postedAt} />
        </Text>
      </div>

      {text === null ? null : <SignalText text={text} />}

      {url === null ? null : (
        <Link
          className="mt-1.5 inline-flex items-center gap-1 text-label/5 font-medium"
          href={url}
          rel="noopener noreferrer"
          target="_blank"
        >
          {sourceLinkLabel(source)}
          <ArrowTopRightOnSquareIcon aria-hidden="true" className="size-3.5" />
        </Link>
      )}
    </li>
  );
}

export function LeadSignals({ signals }: Readonly<LeadSignalsProps>) {
  return (
    <LeadPanelSection title={signals.length > 1 ? `${String(signals.length)} signals` : "Signal"}>
      {signals.length === 0 ? (
        <Text className="text-fg-muted">{UNKNOWN}</Text>
      ) : (
        <ul className="flex flex-col gap-4">
          {signals.map((signal) => (
            <SignalItem key={signal.id} {...signal} />
          ))}
        </ul>
      )}
    </LeadPanelSection>
  );
}
