import { redirect } from "next/navigation";
import { PublicConnectPage } from "../../../../components/connect/PublicConnectPage";
import { resolveInAppConnectRoute } from "../../../../middlewares/resolve-last-organization";

export { metadata } from "../page";

export default async function SignedInConnectPage() {
  const inAppRoute = await resolveInAppConnectRoute();

  if (inAppRoute !== null) {
    redirect(inAppRoute);
  }

  return <PublicConnectPage />;
}
