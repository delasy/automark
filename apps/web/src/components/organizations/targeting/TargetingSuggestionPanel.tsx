"use client";

import { FunnelIcon } from "@heroicons/react/24/outline";
import { routes } from "@huglead/shared/constants";
import { Button } from "@huglead/ui";
import {
  targetingSuggestionRefusalText,
  type TargetingSuggestionRefusal,
} from "../../../lib/targeting-suggestion";
import { useActiveOrganization } from "../../../providers/ActiveOrganizationProvider";
import { DraftNote } from "../product/DraftNote";
import { DraftUndoNote } from "../product/DraftUndoNote";

const TITLE = "Choose who Huglead looks for";

interface TargetingSuggestionPanelProps {
  isAsking: boolean;
  isProfileWritten: boolean;
  isSaving: boolean;
  onAsk: () => void;
  onUndo: (() => void) | null;
  refusal: TargetingSuggestionRefusal | null;
}

export function TargetingSuggestionPanel({
  isAsking,
  isProfileWritten,
  isSaving,
  onAsk,
  onUndo,
  refusal,
}: Readonly<TargetingSuggestionPanelProps>) {
  const { slug } = useActiveOrganization();

  if (onUndo !== null) {
    return (
      <DraftUndoNote
        icon={FunnelIcon}
        isSaving={isSaving}
        onUndo={onUndo}
        text="Suggested from your profile. Nothing is saved yet: check it, then save below."
      />
    );
  }

  if (!isProfileWritten) {
    return (
      <DraftNote
        action={
          <Button className="max-sm:w-full" href={routes.organizationProfile(slug)} size="sm">
            Open company profile
          </Button>
        }
        icon={FunnelIcon}
        text="Describe what you sell first. Then Huglead can suggest who to look for."
        title={TITLE}
      />
    );
  }

  return (
    <DraftNote
      action={
        <Button
          aria-busy={isAsking || undefined}
          className="max-sm:w-full"
          onClick={onAsk}
          size="sm"
          softDisabled={isAsking || isSaving}
        >
          {isAsking ? "Suggesting\u2026" : "Suggest from my profile"}
        </Button>
      }
      icon={FunnelIcon}
      isProblem={refusal !== null}
      text={askText(isAsking, refusal)}
      title={TITLE}
    />
  );
}

function askText(isAsking: boolean, refusal: TargetingSuggestionRefusal | null): string {
  if (isAsking) {
    return "Reading your profile. This can take a minute.";
  }

  return refusal === null
    ? "Right now it looks for everyone who shows a need. It can suggest who to look for from your profile."
    : targetingSuggestionRefusalText[refusal];
}
