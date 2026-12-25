import { routes } from "@huglead/shared/constants";
import { Button, cn, Heading, Text } from "@huglead/ui";
import { BluePanel } from "../BluePanel";
import { SetupSteps } from "../SetupSteps";
import { AppPage } from "../shell/AppPage";

interface OrganizationHomePageProps {
  organizationSlug: string;
}

export function OrganizationHomePage({ organizationSlug }: Readonly<OrganizationHomePageProps>) {
  return (
    <AppPage title="Home">
      <div className="@container flex flex-col gap-3.5">
        <BluePanel
          className="items-start px-5.5 py-6 @2xl:px-10 @2xl:py-9.5"
          glowClassName="via-80% to-banner-glow @2xl:via-70% @4xl:via-60% @6xl:via-45%"
          peaksClassName={cn(
            "-right-6 h-22 w-44 @2xl:right-0 @2xl:h-35 @2xl:w-70",
            "@4xl:h-42 @4xl:w-84 @6xl:h-57.5 @6xl:w-115",
          )}
        >
          <Heading
            className={cn(
              "text-heading-28 tracking-heading text-balance text-accent-fg",
              "@2xl:text-heading-36 @2xl:tracking-title @4xl:text-heading-42",
            )}
            level={2}
          >
            Huglead works inside your assistant
          </Heading>
          <Text
            className={cn(
              "mt-2 text-prose/5.5 text-pretty text-white",
              "@2xl:mt-2.5 @2xl:text-lead/5.75 @2xl:text-white/92",
            )}
          >
            Connect it once, then ask for leads in chat.
          </Text>
          <Button
            className="mt-5 px-5.5 @2xl:mt-7"
            href={routes.organizationConnect(organizationSlug)}
            size="lg"
            variant="inverse"
          >
            Connect your assistant
          </Button>
        </BluePanel>

        <SetupSteps />
      </div>
    </AppPage>
  );
}
