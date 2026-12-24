import { routes } from "@huglead/shared/constants";
import { Button, cn, Heading, Text } from "@huglead/ui";
import { BluePanel } from "../BluePanel";
import { AppPage } from "../shell/AppPage";

export function TeamHomePage() {
  return (
    <AppPage title="Home">
      <BluePanel
        className="min-h-46 px-5.5 py-6 lg:min-h-57.5 lg:px-10 lg:py-9.5"
        peaksClassName="md:h-31.25 md:w-62.5 lg:h-45 lg:w-90 xl:h-57.5 xl:w-115"
      >
        <div className="flex flex-col items-start gap-2 sm:max-w-[60%] lg:gap-2.5">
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
      </BluePanel>
    </AppPage>
  );
}
