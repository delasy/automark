import { Suspense } from "react";
import { LeadsPage } from "../../../components/leads/LeadsPage";

export default function OrganizationLeads() {
  return (
    <Suspense fallback={null}>
      <LeadsPage />
    </Suspense>
  );
}
