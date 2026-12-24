import { routes } from "@huglead/shared/constants";
import { Button } from "@huglead/ui";
import { MinimalPageShell } from "../components/layouts/MinimalPageShell";
import { PageMessage } from "../components/PageMessage";
import { notFoundPageMetadata, notFoundPageTitle } from "../lib/app-metadata";

export const metadata = notFoundPageMetadata;

export default function NotFound() {
  return (
    <MinimalPageShell>
      <title>{notFoundPageTitle}</title>

      <PageMessage
        actions={
          <>
            <Button href={routes.home} size="lg">
              Go home
            </Button>
            <Button color="neutral" href={routes.login} size="lg" variant="outline">
              Log in
            </Button>
          </>
        }
        heading="Nothing lives at this URL"
        picture={
          <span
            aria-hidden="true"
            className="text-[10rem]/[0.86] font-semibold tracking-[-0.07em] text-white/62 select-none md:text-[18.75rem]/[0.86]"
          >
            404
          </span>
        }
      >
        The address is wrong, or the page moved. Team pages are private, so they read as missing
        until you sign in.
      </PageMessage>
    </MinimalPageShell>
  );
}
