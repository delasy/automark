"use client";

import { Checkbox, Text } from "@huglead/ui";
import { useId } from "react";
import type { TargetingForm } from "../../../hooks/useTargetingDraft";
import { buyingEvents, buyingMoments, toggledEvent } from "../../../lib/buying-moments";
import { LabeledGroup } from "../../forms/LabeledGroup";

interface SignalsFieldProps {
  targeting: TargetingForm;
}

export function SignalsField({ targeting }: Readonly<SignalsFieldProps>) {
  const id = useId();
  const { trackedEvents } = targeting.values;

  return (
    <LabeledGroup label="Buying moments">
      <ul className="flex flex-col divide-y divide-border">
        {buyingEvents.map((event) => {
          const { description, label } = buyingMoments[event];
          const labelId = `${id}-${event}-label`;
          const descriptionId = `${id}-${event}-description`;

          return (
            <li key={event}>
              <label className="flex cursor-pointer items-start gap-3 py-3">
                <Checkbox
                  aria-describedby={descriptionId}
                  aria-labelledby={labelId}
                  checked={trackedEvents.includes(event)}
                  className="mt-px"
                  onCheckedChange={() =>
                    targeting.change({ trackedEvents: toggledEvent(trackedEvents, event) })
                  }
                />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <Text as="span" className="font-medium" id={labelId}>
                    {label}
                  </Text>
                  <Text as="span" className="text-dense/4.5 text-fg-muted" id={descriptionId}>
                    {description}
                  </Text>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <Text className="text-dense/4.5 text-fg-muted">These start with your plan.</Text>
    </LabeledGroup>
  );
}
