"use client";

import { GlobeAltIcon } from "@heroicons/react/24/outline";
import { routes } from "@huglead/shared/constants";
import { Button } from "@huglead/ui";
import { websiteHost } from "../../../lib/company-profile-form";
import { profileDraftNote, type ProfileDraftRefusal } from "../../../lib/profile-draft";
import { useActiveOrganization } from "../../../providers/ActiveOrganizationProvider";
import { DraftNote } from "../product/DraftNote";
import { DraftUndoNote } from "../product/DraftUndoNote";

interface ProfileDraftPanelProps {
  isFromWebsite: boolean;
  isMissing: boolean;
  isSaving: boolean;
  isUnread: boolean;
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
  isUnread,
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

  const isOffer = isMissing && !isUnread;
  const idleLabel = isUnread ? "Try again" : "Write it from my website";

  return (
    <DraftNote
      action={
        <Button
          aria-busy={isWriting || undefined}
          className="max-sm:w-full"
          color={isOffer ? "primary" : "neutral"}
          onClick={onWrite}
          size="sm"
          softDisabled={isWriting || isSaving}
          variant={isOffer ? "solid" : "outline"}
        >
          {isWriting ? "Writing\u2026" : idleLabel}
        </Button>
      }
      icon={GlobeAltIcon}
      {...profileDraftNote({ host, isUnread, isWriting, refusal })}
    />
  );
}
