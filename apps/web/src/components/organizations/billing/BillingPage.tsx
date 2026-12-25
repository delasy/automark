"use client";

import { routes } from "@huglead/shared/constants";
import { redirect } from "next/navigation";
import { useOrganizationBilling } from "../../../hooks/useOrganizationBilling";
import { canManageOrganization } from "../../../lib/organization-permissions";
import { useActiveOrganization } from "../../../providers/ActiveOrganizationProvider";
import { AccountSection } from "../../account/AccountSection";
import { SectionPanel } from "../../account/SectionPanel";
import { LoadErrorRetry } from "../../LoadErrorRetry";
import { AppPage } from "../../shell/AppPage";
import { BillingAddressSection } from "./BillingAddressSection";
import { BillingSkeleton } from "./BillingSkeleton";
import { OrganizationPlanSection } from "./plan/OrganizationPlanSection";

export function BillingPage() {
  const organization = useActiveOrganization();
  const canManage = canManageOrganization(organization.viewerRole);
  const { data, isError, isPending, refetch } = useOrganizationBilling(organization.id);
  const loadFailed = data === undefined && isError;

  if (!canManage) {
    redirect(routes.organizationSettings(organization.slug));
  }

  return (
    <AppPage capped title="Billing">
      <SectionPanel>
        <AccountSection description="One plan with everything included." title="Subscription" wide>
          <OrganizationPlanSection organizationId={organization.id} />
        </AccountSection>

        <AccountSection description="Shown on your invoices." title="Billing address" wide>
          {isPending ? <BillingSkeleton /> : null}

          {loadFailed ? (
            <LoadErrorRetry
              message="We couldn't load your billing address."
              onRetry={() => void refetch()}
            />
          ) : null}

          {data !== undefined ? (
            <BillingAddressSection address={data.address} organizationId={organization.id} />
          ) : null}
        </AccountSection>
      </SectionPanel>
    </AppPage>
  );
}
