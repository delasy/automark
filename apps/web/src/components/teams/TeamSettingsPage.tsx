"use client";

import { Text } from "@huglead/ui";
import { useActiveTeam } from "../../providers/ActiveTeamProvider";
import { AccountSection } from "../account/AccountSection";
import { SectionPanel } from "../account/SectionPanel";
import { AppPage } from "../shell/AppPage";
import { canManageTeam } from "./members/team-permissions";
import { TeamDeleteSection } from "./TeamDeleteSection";
import { TeamNameSlugForm } from "./TeamNameSlugForm";

export function TeamSettingsPage() {
  const team = useActiveTeam();
  const canManage = canManageTeam(team.viewerRole);

  return (
    <AppPage capped title="General">
      <SectionPanel>
        {canManage ? (
          <AccountSection
            description="Your team's name, and the slug in its URLs."
            title="Name and slug"
          >
            <TeamNameSlugForm
              initialName={team.name}
              initialSlug={team.slug}
              key={`${team.id}-${team.slug}`}
              teamId={team.id}
            />
          </AccountSection>
        ) : (
          <AccountSection
            description="The team name and URL slug are managed by owners and admins."
            title="Name and slug"
          >
            <div className="flex flex-col gap-0.5">
              <Text className="text-row/5 font-medium wrap-anywhere">{team.name}</Text>
              <Text className="wrap-anywhere text-fg-muted">{team.slug}</Text>
            </div>
          </AccountSection>
        )}

        <TeamDeleteSection team={team} />
      </SectionPanel>
    </AppPage>
  );
}
