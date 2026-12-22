"use client";

import { MonoLabel } from "@automark/ui";
import { useId, type ReactNode } from "react";

export interface ComboboxGroup {
  error: string | null;
  key: string;
  label: string;
}

export interface ComboboxGrouping<T> {
  groupOf: (item: T) => string | null;
  groups: readonly ComboboxGroup[];
}

export interface ComboboxEntry<T> {
  index: number;
  item: T;
}

interface ComboboxGroupedListProps<T> {
  entries: readonly ComboboxEntry<T>[];
  grouping: ComboboxGrouping<T>;
  renderEntry: (entry: ComboboxEntry<T>) => ReactNode;
}

interface ComboboxGroupSectionProps {
  children: ReactNode;
  group: ComboboxGroup;
  headingId: string;
}

function ComboboxGroupSection({ children, group, headingId }: Readonly<ComboboxGroupSectionProps>) {
  return (
    <li role="presentation">
      <MonoLabel className="px-2 pt-2 pb-1 uppercase" id={headingId}>
        {group.label}
      </MonoLabel>

      {group.error === null ? null : (
        <div className="px-2 py-1.5 text-sm/5 text-danger-ink">{group.error}</div>
      )}

      <ul aria-labelledby={headingId} role="group">
        {children}
      </ul>
    </li>
  );
}

export function ComboboxGroupedList<T>({
  entries,
  grouping,
  renderEntry,
}: Readonly<ComboboxGroupedListProps<T>>) {
  const baseId = useId();
  const ungrouped = entries.filter((entry) => grouping.groupOf(entry.item) === null);

  return (
    <>
      {ungrouped.map(renderEntry)}

      {grouping.groups.map((group) => {
        const members = entries.filter((entry) => grouping.groupOf(entry.item) === group.key);

        return members.length === 0 && group.error === null ? null : (
          <ComboboxGroupSection group={group} headingId={`${baseId}-${group.key}`} key={group.key}>
            {members.map(renderEntry)}
          </ComboboxGroupSection>
        );
      })}
    </>
  );
}
