import { routes } from "@huglead/shared/constants";
import { Heading } from "@huglead/ui";
import type { Metadata } from "next";
import { ConnectCard } from "../../../components/connect/ConnectCard";
import { MinimalPageShell } from "../../../components/layouts/MinimalPageShell";
import {
  SiteHeaderVisitorButtons,
  SiteHeaderVisitorMenuLogin,
} from "../../../components/layouts/SiteHeaderVisitorActions";
import { CONNECT_COPY } from "../../../content/marketing-copy";
import { canonicalPageMetadata } from "../../../lib/site-url";

export const metadata: Metadata = {
  title: CONNECT_COPY.title,
  description: CONNECT_COPY.description,
  ...canonicalPageMetadata(routes.connect),
};

export default function ConnectPage() {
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
