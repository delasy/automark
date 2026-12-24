import { routes } from "@huglead/shared/constants";
import { Heading } from "@huglead/ui";
import { CONNECT_COPY } from "../../content/marketing-copy";
import { MinimalPageShell } from "../layouts/MinimalPageShell";
import {
  SiteHeaderVisitorButtons,
  SiteHeaderVisitorMenuLogin,
} from "../layouts/SiteHeaderVisitorActions";
import { ConnectCard } from "./ConnectCard";

export function PublicConnectPage() {
  return (
    <MinimalPageShell
      className="max-w-220 pt-5 pb-14 md:pt-10 md:pb-18"
      currentPath={routes.connect}
      headerActions={<SiteHeaderVisitorButtons />}
      headerMenuActions={<SiteHeaderVisitorMenuLogin />}
    >
      <Heading className="mb-4 text-title md:mb-5 md:text-page" level={1}>
        {CONNECT_COPY.heading}
      </Heading>

      <ConnectCard />
    </MinimalPageShell>
  );
}
