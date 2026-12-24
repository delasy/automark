import { routes } from "@huglead/shared/constants";
import { Button, cn, Heading, Peaks, Text } from "@huglead/ui";
import { AppPage } from "../shell/AppPage";

export function TeamHomePage() {
  return (
    <AppPage title="Home">
      <div
        className={cn(
          "relative flex min-h-46 flex-col overflow-hidden rounded-feature px-5.5 py-6",
          "bg-linear-120/srgb from-banner-start via-accent via-70% to-banner-end",
          "lg:min-h-57.5 lg:px-10 lg:py-9.5",
        )}
      >
        <Peaks
          className={cn(
            "absolute right-0 bottom-0 h-31.25 w-62.5 overflow-visible",
            "lg:h-45 lg:w-90 xl:h-57.5 xl:w-115",
          )}
          variant="banner"
        />

        <div className="relative flex flex-col items-start gap-2 sm:max-w-[60%] lg:gap-2.5">
          <Heading
            className={cn(
              "text-heading-28 tracking-title text-balance text-accent-fg",
              "lg:text-heading-42",
            )}
            level={2}
          >
            Huglead works inside your assistant
          </Heading>
          <Text className="text-prose/[1.45] text-pretty text-white lg:text-lead/5.5">
            Connect it once, then ask for leads in chat.
          </Text>
          <Button className="mt-3" href={routes.connect} size="lg" variant="inverse">
            Connect your assistant
          </Button>
        </div>
      </div>
    </AppPage>
  );
}
