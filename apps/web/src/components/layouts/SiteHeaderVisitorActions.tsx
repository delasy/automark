import { routes } from "@huglead/shared/constants";
import { Button } from "@huglead/ui";
import { SiteHeaderAuthButtons } from "./SiteHeaderAuthButtons";
import { SiteHeaderMenuLogin } from "./SiteHeaderMenuLogin";
import { VisitorSwitch } from "./VisitorSwitch";

function AccountButton() {
  return (
    <Button color="neutral" href={routes.account} variant="outline">
      Account
    </Button>
  );
}

export function SiteHeaderVisitorButtons() {
  return <VisitorSwitch signedIn={<AccountButton />} signedOut={<SiteHeaderAuthButtons />} />;
}

export function SiteHeaderVisitorMenuLogin() {
  return <VisitorSwitch signedIn={null} signedOut={<SiteHeaderMenuLogin />} />;
}
