import type { ChangelogItem } from "@huglead/shared/changelog";
import { Heading } from "@huglead/ui";
import { ChangelogEntry } from "./ChangelogEntry";

export interface ChangelogMonthGroup {
  items: ChangelogItem[];
  label: string;
}

interface ChangelogMonthSectionProps {
  group: ChangelogMonthGroup;
}

export function ChangelogMonthSection({ group }: Readonly<ChangelogMonthSectionProps>) {
  return (
    <section className="grid gap-3 md:grid-cols-[11.25rem_minmax(0,1fr)] md:gap-10">
      <Heading className="text-card/5.5 tracking-body md:pt-7.5" level={2}>
        {group.label}
      </Heading>

      <div className="flex min-w-0 flex-col gap-4">
        {group.items.map((item) => (
          <ChangelogEntry item={item} key={item.id} />
        ))}
      </div>
    </section>
  );
}
