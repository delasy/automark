import { routes } from "@huglead/shared/constants";
import type { Metadata } from "next";
import { PublicConnectPage } from "../../../components/connect/PublicConnectPage";
import { CONNECT_COPY } from "../../../content/marketing-copy";
import { canonicalPageMetadata } from "../../../lib/site-url";

export const metadata: Metadata = {
  title: CONNECT_COPY.title,
  description: CONNECT_COPY.description,
  ...canonicalPageMetadata(routes.connect),
};

export default function ConnectPage() {
  return <PublicConnectPage />;
}
