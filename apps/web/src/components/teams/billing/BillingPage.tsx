"use client";

import { routes } from "@automark/shared/constants";
import { Text } from "@automark/ui";
import { redirect } from "next/navigation";
import { useTeamBilling } from "../../../hooks/useTeamBilling";
import { useActiveTeam } from "../../../providers/ActiveTeamProvider";
import { AccountSection } from "../../account/AccountSection";
import { canManageTeam } from "../members/team-permissions";
import { TeamSettingsLayout } from "../TeamSettingsLayout";
import { BillingAddressSection } from "./BillingAddressSection";
import { BillingSkeleton } from "./BillingSkeleton";
import { TeamPlanSection } from "./plan/TeamPlanSection";

export function BillingPage() {
  const team = useActiveTeam();
  const canManage = canManageTeam(team.viewerRole);
  const { data, isPending, isError } = useTeamBilling(team.id);
  const loadFailed = data === undefined && isError;

  if (!canManage) {
    redirect(routes.teamSettings(team.slug));
  }

  return (
    <TeamSettingsLayout title="Billing">
      <AccountSection
        description="Plans renew monthly or annually at a flat team price."
        title="Plan"
      >
        <TeamPlanSection teamId={team.id} />
      </AccountSection>

      <AccountSection description="Shown on your team's invoices." title="Billing address">
        {isPending ? <BillingSkeleton /> : null}

        {loadFailed ? (
          <div className="rounded-md py-12 text-center inset-ring inset-ring-border">
            <Text className="text-fg-muted">
              We couldn&apos;t load billing for this team. Try refreshing the page.
            </Text>
          </div>
        ) : null}

        {data !== undefined ? (
          <BillingAddressSection address={data.address} teamId={team.id} />
        ) : null}
      </AccountSection>
    </TeamSettingsLayout>
  );
}
