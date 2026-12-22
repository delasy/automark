import { MinimalPageShell } from "../../components/layouts/MinimalPageShell";
import { marketingReadingColumnClassName } from "../../components/marketing/marketing-prose.constant";

export default function LegalGroupLayout({ children }: LayoutProps<"/">) {
  return (
    <MinimalPageShell maxWidthClass={marketingReadingColumnClassName}>{children}</MinimalPageShell>
  );
}
