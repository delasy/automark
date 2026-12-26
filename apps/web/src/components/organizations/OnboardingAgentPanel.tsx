"use client";

import { routes } from "@huglead/shared/constants";
import { Button, Text } from "@huglead/ui";
import { useOrganizations } from "../../hooks/useOrganizations";
import { setupPrompt } from "../../lib/setup-prompt";
import { CopyField } from "../CopyField";
import { NewTabAnchor } from "../connect/ConnectMarkdown";

interface OnboardingAgentPanelProps {
  onClose: () => void;
  organizationId: string | null;
}

export function OnboardingAgentPanel({
  onClose,
  organizationId,
}: Readonly<OnboardingAgentPanelProps>) {
  const { data: organizations = [] } = useOrganizations();
  const organization = organizations.find(({ id }) => id === organizationId);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Text className="text-prose/5.75 text-fg-soft">
          Give this to Claude Code, Codex, Cursor or another agent:
        </Text>
        <CopyField
          subject="prompt"
          text={setupPrompt(organizations.length > 1 ? organization : undefined)}
        />
      </div>

      <Text className="text-prose/5.75 text-pretty text-fg-soft">
        This page moves along with it, and you pay here at the end.
      </Text>

      <Text className="text-dense/4.5 text-pretty text-fg-muted">
        In a chat app such as Claude or ChatGPT,{" "}
        <NewTabAnchor href={routes.connect}>connect Huglead</NewTabAnchor> first, then send the same
        prompt.
      </Text>

      <Button className="w-full" color="neutral" onClick={onClose} size="lg" variant="plain">
        Do it here instead
      </Button>
    </div>
  );
}
