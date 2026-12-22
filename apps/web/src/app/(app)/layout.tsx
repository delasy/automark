import { AuthenticatedShell } from "../../components/layouts/AuthenticatedShell";
import { appLayoutMetadata } from "../../lib/app-metadata";

export const metadata = appLayoutMetadata;

export default function AppGroupLayout({ children }: LayoutProps<"/">) {
  return <AuthenticatedShell>{children}</AuthenticatedShell>;
}
