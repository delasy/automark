import { changelogCards } from "@huglead/shared/changelog";
import { AccountShell } from "../../../components/organizations/AccountShell";

export default function AccountLayout({ children }: LayoutProps<"/">) {
  return <AccountShell updateCards={changelogCards}>{children}</AccountShell>;
}
