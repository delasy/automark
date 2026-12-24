"use client";

import { routes } from "@huglead/shared/constants";
import { redirect } from "next/navigation";
import { useTeamBilling } from "../../../hooks/useTeamBilling";
import { useActiveTeam } from "../../../providers/ActiveTeamProvider";
import { AccountSection } from "../../account/AccountSection";
import { SectionPanel } from "../../account/SectionPanel";
import { LoadErrorRetry } from "../../LoadErrorRetry";
import { AppPage } from "../../shell/AppPage";
import { canManageTeam } from "../members/team-permissions";
import { BillingAddressSection } from "./BillingAddressSection";
import { BillingSkeleton } from "./BillingSkeleton";
import { TeamPlanSection } from "./plan/TeamPlanSection";

export function BillingPage() {
  const team = useActiveTeam();
  const canManage = canManageTeam(team.viewerRole);
  const { data, isError, isPending, refetch } = useTeamBilling(team.id);
  const loadFailed = data === undefined && isError;

  if (!canManage) {
    redirect(routes.teamSettings(team.slug));
  }

  return (
    <AppPage capped title="Billing">
      <SectionPanel>
        <AccountSection description="One plan with everything included." title="Subscription" wide>
          <TeamPlanSection teamId={team.id} />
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
            <BillingAddressSection address={data.address} teamId={team.id} />
          ) : null}
        </AccountSection>
      </SectionPanel>
    </AppPage>
  );
}
