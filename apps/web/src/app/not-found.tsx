import { routes } from "@automark/shared/constants";
import { Button, cn, Heading, Text } from "@automark/ui";
import { MinimalPageShell } from "../components/layouts/MinimalPageShell";
import { MarketingHeaderBand } from "../components/marketing/MarketingHeaderBand";
import {
  marketingEyebrowClassName,
  marketingHeadingClassName,
} from "../components/marketing/marketing-type.constant";
import { notFoundPageMetadata, notFoundPageTitle } from "../lib/app-metadata";

export const metadata = notFoundPageMetadata;

export default function NotFound() {
  return (
    <MinimalPageShell maxWidthClass="max-w-3xl">
      <title>{notFoundPageTitle}</title>

      <MarketingHeaderBand>
        <Text className={marketingEyebrowClassName}>404</Text>
        <Heading
          className={cn("mt-4", marketingHeadingClassName(32, 40), "text-balance")}
          level={1}
        >
          Nothing lives at this URL
        </Heading>
        <Text className="mt-4 max-w-2xl text-base/6 text-pretty text-fg-muted">
          The address is wrong, or the page moved. Team pages are private, so they read as missing
          until you sign in.
        </Text>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Button href={routes.home}>Go home</Button>
          <Button color="neutral" href={routes.login} variant="outline">
            Log in
          </Button>
        </div>
      </MarketingHeaderBand>
    </MinimalPageShell>
  );
}
