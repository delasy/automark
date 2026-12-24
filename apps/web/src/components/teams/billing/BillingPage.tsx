"use client";

import { routes } from "@huglead/shared/constants";
import { redirect } from "next/navigation";
import { useTeamBilling } from "../../../hooks/useTeamBilling";
import { useActiveTeam } from "../../../providers/ActiveTeamProvider";
import { AccountSection } from "../../account/AccountSection";
import { LoadErrorRetry } from "../../LoadErrorRetry";
import { canManageTeam } from "../members/team-permissions";
import { TeamSettingsLayout } from "../TeamSettingsLayout";
import { BillingAddressSection } from "./BillingAddressSection";
import { BillingSkeleton } from "./BillingSkeleton";
import { TeamPlanSection } from "./plan/TeamPlanSection";

export function BillingPage() {
  const team = useActiveTeam();
  const canManage = canManageTeam(team.viewerRole);
  const { data, isError, isFetching, isPending, refetch } = useTeamBilling(team.id);
  const loadFailed = data === undefined && isError;

  if (!canManage) {
    redirect(routes.teamSettings(team.slug));
  }

  return (
    <TeamSettingsLayout title="Billing">
      <AccountSection title="Subscription">
        <TeamPlanSection teamId={team.id} />
      </AccountSection>

      <AccountSection description="Shown on your invoices." title="Billing address">
        {isPending ? <BillingSkeleton /> : null}

        {loadFailed ? (
          <LoadErrorRetry
            message="We couldn't load your billing address."
            onRetry={() => void refetch()}
            retrying={isFetching}
          />
        ) : null}

        {data !== undefined ? (
          <BillingAddressSection address={data.address} teamId={team.id} />
        ) : null}
      </AccountSection>
    </TeamSettingsLayout>
  );
}
