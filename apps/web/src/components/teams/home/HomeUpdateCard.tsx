import { MegaphoneIcon } from "@heroicons/react/24/outline";
import type { ChangelogItem } from "@huglead/shared/changelog";
import { routes } from "@huglead/shared/constants";
import { formatDatetime } from "@huglead/shared/utils";
import { Text } from "@huglead/ui";
import { HomeCard, HomeCardFact } from "./HomeCard";

export type HomeUpdate = Pick<ChangelogItem, "date" | "description" | "id" | "title" | "version">;

interface HomeUpdateCardProps {
  update: HomeUpdate;
}

export function HomeUpdateCard({ update }: Readonly<HomeUpdateCardProps>) {
  return (
    <HomeCard
      href={`${routes.changelog}#${update.id}`}
      icon={MegaphoneIcon}
      linkLabel="Read the changelog"
      title="What's new"
    >
      <HomeCardFact
        detail={
          <>
            v{update.version},{" "}
            <time dateTime={update.date}>{formatDatetime(update.date, "medium")}</time>
          </>
        }
        value={update.title}
      />
      <Text className="mt-2.5 line-clamp-2 text-row/5 text-fg-soft lg:mt-4">
        {update.description}
      </Text>
    </HomeCard>
  );
}
