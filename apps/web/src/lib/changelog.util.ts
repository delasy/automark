import { changelogItems } from "@automark/shared/changelog";
import type { ChangelogMonthGroup } from "../components/changelog/ChangelogMonthSection";

const monthFormatter = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

export function changelogMonthLabel(date: string): string {
  return monthFormatter.format(new Date(`${date}T00:00:00Z`));
}

export function groupChangelogByMonth(): ChangelogMonthGroup[] {
  const groups: ChangelogMonthGroup[] = [];

  for (const item of changelogItems) {
    const label = changelogMonthLabel(item.date);
    const lastGroup = groups[groups.length - 1];

    if (lastGroup !== undefined && lastGroup.label === label) {
      lastGroup.items.push(item);
    } else {
      groups.push({ items: [item], label });
    }
  }

  return groups;
}
