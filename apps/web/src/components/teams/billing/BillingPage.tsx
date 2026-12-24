"use client";

import { routes } from "@huglead/shared/constants";
import { Text } from "@huglead/ui";
import { redirect } from "next/navigation";
import { useTeamBilling } from "../../../hooks/useTeamBilling";
import { useActiveTeam } from "../../../providers/ActiveTeamProvider";
import { AccountSection } from "../../account/AccountSection";
import { SectionPanel } from "../../account/SectionPanel";
import { AppPage } from "../../shell/AppPage";
import { canManageTeam } from "../members/team-permissions";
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
    <AppPage title="Billing">
      <SectionPanel>
        <AccountSection
          description="Plans renew monthly or annually at a flat team price."
          title="Plan"
          wide
        >
          <TeamPlanSection teamId={team.id} />
        </AccountSection>

        <AccountSection description="Shown on your team's invoices." title="Billing address" wide>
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
      </SectionPanel>
    </AppPage>
  );
}
