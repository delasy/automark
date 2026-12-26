"use client";

import { GlobeAltIcon } from "@heroicons/react/24/outline";
import { routes } from "@huglead/shared/constants";
import { Button } from "@huglead/ui";
import { websiteHost } from "../../../lib/company-profile-form";
import { profileDraftRefusalText, type ProfileDraftRefusal } from "../../../lib/profile-draft";
import { useActiveOrganization } from "../../../providers/ActiveOrganizationProvider";
import { DraftNote } from "../product/DraftNote";
import { DraftUndoNote } from "../product/DraftUndoNote";

interface ProfileDraftPanelProps {
  isFromWebsite: boolean;
  isMissing: boolean;
  isSaving: boolean;
  isWriting: boolean;
  onUndo: (() => void) | null;
  onWrite: () => void;
  refusal: ProfileDraftRefusal | null;
  website: string | null;
}

export function ProfileDraftPanel({
  isFromWebsite,
  isMissing,
  isSaving,
  isWriting,
  onUndo,
  onWrite,
  refusal,
  website,
}: Readonly<ProfileDraftPanelProps>) {
  const { slug } = useActiveOrganization();

  if (website === null) {
    return (
      <DraftNote
        action={
          <Button
            className="max-sm:w-full"
            color="neutral"
            href={routes.organizationSettings(slug)}
            size="sm"
            variant="outline"
          >
            Add your website
          </Button>
        }
        icon={GlobeAltIcon}
        text="With your website, Huglead can write this for you."
      />
    );
  }

  const host = websiteHost(website);

  if (onUndo !== null) {
    return (
      <DraftUndoNote
        icon={GlobeAltIcon}
        isSaving={isSaving}
        onUndo={onUndo}
        text={`${isFromWebsite ? `Written from ${host}` : `Huglead couldn't read ${host}, so it used your description`}. Nothing is saved yet: check it, then save below.`}
      />
    );
  }

  return (
    <DraftNote
      action={
        <Button
          aria-busy={isWriting || undefined}
          className="max-sm:w-full"
          color={isMissing ? "primary" : "neutral"}
          onClick={onWrite}
          size="sm"
          softDisabled={isWriting || isSaving}
          variant={isMissing ? "solid" : "outline"}
        >
          {isWriting ? "Writing\u2026" : "Write it from my website"}
        </Button>
      }
      icon={GlobeAltIcon}
      isProblem={refusal !== null}
      text={draftText({ host, isWriting, refusal })}
    />
  );
}

interface DraftTextInput {
  host: string;
  isWriting: boolean;
  refusal: ProfileDraftRefusal | null;
}

function draftText({ host, isWriting, refusal }: Readonly<DraftTextInput>): string {
  if (isWriting) {
    return `Reading ${host} and writing your profile. This can take a minute.`;
  }

  return refusal === null
    ? `Huglead can read ${host} and write this for you.`
    : profileDraftRefusalText[refusal];
}
