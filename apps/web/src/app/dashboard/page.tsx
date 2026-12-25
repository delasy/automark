import { redirect } from "next/navigation";
import { resolveLastOrganizationRoute } from "../../middlewares/resolve-last-organization";

export default async function DashboardPage() {
  redirect(await resolveLastOrganizationRoute());
}
