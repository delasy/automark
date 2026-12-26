"use client";

import { cn, Switch, Text } from "@huglead/ui";
import { useId } from "react";
import type { TargetingForm } from "../../../hooks/useTargetingDraft";
import { buyingEvents, buyingMoments, toggledEvent } from "../../../lib/buying-moments";
import { LabeledGroup } from "../../forms/LabeledGroup";
import { buyingEventIcons } from "../../signals/signal-icons";

interface SignalsFieldProps {
  targeting: TargetingForm;
}

export function SignalsField({ targeting }: Readonly<SignalsFieldProps>) {
  const id = useId();
  const { isReadOnly, values } = targeting;
  const { trackedEvents } = values;

  return (
    <LabeledGroup label="Buying moments">
      <ul className="flex flex-col divide-y divide-border">
        {buyingEvents.map((event) => {
          const { description, label } = buyingMoments[event];
          const Icon = buyingEventIcons[event];
          const switchId = `${id}-${event}`;
          const labelId = `${switchId}-label`;
          const descriptionId = `${switchId}-description`;

          return (
            <li className="flex items-start gap-5 py-3 first:pt-0" key={event}>
              <label
                className={cn(
                  "flex min-w-0 flex-1 items-start gap-3",
                  isReadOnly ? null : "cursor-pointer",
                )}
                htmlFor={switchId}
              >
                <Icon className="size-5 shrink-0 text-fg-muted" />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <Text as="span" className="font-medium" id={labelId}>
                    {label}
                  </Text>
                  <Text as="span" className="text-dense/4.5 text-fg-muted" id={descriptionId}>
                    {description}
                  </Text>
                </span>
              </label>
              <Switch
                aria-describedby={descriptionId}
                aria-labelledby={labelId}
                checked={trackedEvents.includes(event)}
                disabled={isReadOnly}
                id={switchId}
                onCheckedChange={() =>
                  targeting.change({ trackedEvents: toggledEvent(trackedEvents, event) })
                }
              />
            </li>
          );
        })}
      </ul>
    </LabeledGroup>
  );
}
