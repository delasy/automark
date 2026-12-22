import { redirect } from "next/navigation";
import { resolveLastTeamRoute } from "../../middlewares/resolve-last-team";

export default async function DashboardPage() {
  redirect(await resolveLastTeamRoute());
}
