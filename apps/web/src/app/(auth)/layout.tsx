import { AuthShell } from "../../components/auth/AuthShell";

export default function AuthGroupLayout({ children }: LayoutProps<"/">) {
  return <AuthShell>{children}</AuthShell>;
}
