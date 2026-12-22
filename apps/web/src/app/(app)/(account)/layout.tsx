import { changelogCards } from "@automark/shared/changelog";
import { AccountShell } from "../../../components/teams/AccountShell";

export default function AccountLayout({ children }: LayoutProps<"/">) {
  return <AccountShell updateCards={changelogCards}>{children}</AccountShell>;
}
