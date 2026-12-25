"use client";

import { GlobeAltIcon } from "@heroicons/react/24/outline";
import { routes } from "@huglead/shared/constants";
import { Button, cn, Text } from "@huglead/ui";
import type { ReactNode } from "react";
import { websiteHost } from "../../../lib/company-profile-form";
import { profileDraftRefusalText, type ProfileDraftRefusal } from "../../../lib/profile-draft";
import { useActiveOrganization } from "../../../providers/ActiveOrganizationProvider";

interface ProfileDraftPanelProps {
  isMissing: boolean;
  isWriting: boolean;
  onUndo: (() => void) | null;
  onWrite: () => void;
  refusal: ProfileDraftRefusal | null;
  website: string | null;
}

export function ProfileDraftPanel({
  isMissing,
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
        text="With your website, Huglead can write this for you."
      />
    );
  }

  const host = websiteHost(website);

  if (onUndo !== null) {
    return (
      <DraftNote
        action={
          <Button
            className="max-sm:w-full"
            color="neutral"
            onClick={onUndo}
            size="sm"
            variant="outline"
          >
            Undo
          </Button>
        }
        text={`Written from ${host}. Nothing is saved yet: check it, then save below.`}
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
          softDisabled={isWriting}
          variant={isMissing ? "solid" : "outline"}
        >
          {isWriting ? "Writing\u2026" : "Write it from my website"}
        </Button>
      }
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

interface DraftNoteProps {
  action: ReactNode;
  isProblem?: boolean;
  text: string;
}

function DraftNote({ action, isProblem = false, text }: Readonly<DraftNoteProps>) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-2.75 gap-y-2.5 rounded-note py-2.5 pr-3 pl-3.5",
        isProblem ? "bg-warning-note text-warning-ink" : "bg-accent-wash text-accent-ink",
      )}
    >
      <GlobeAltIcon className="size-4.75 shrink-0" />
      <Text className="min-w-0 flex-1 text-pretty wrap-anywhere text-current" role="status">
        {text}
      </Text>
      {action}
    </div>
  );
}
