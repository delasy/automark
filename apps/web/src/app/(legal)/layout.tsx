import { MinimalPageShell } from "../../components/layouts/MinimalPageShell";

export default function LegalGroupLayout({ children }: LayoutProps<"/">) {
  return <MinimalPageShell className="max-w-260 pt-4 pb-12 md:pt-10">{children}</MinimalPageShell>;
}
