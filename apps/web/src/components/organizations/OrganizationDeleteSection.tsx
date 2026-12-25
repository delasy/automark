"use client";

import { TrashIcon } from "@heroicons/react/24/outline";
import type { OrganizationDto } from "@huglead/shared/dtos";
import { Button, Presence, Text } from "@huglead/ui";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { useAfterDone } from "../../hooks/useAfterDone";
import { useDeleteOrganization } from "../../hooks/useDeleteOrganization";
import { useExitOrganization } from "../../hooks/useExitOrganization";
import { useOrganizations } from "../../hooks/useOrganizations";
import { useIsAskingToLeave } from "../../hooks/useUnsavedChanges";
import { getErrorMessage } from "../../lib/api-response";
import { leaveFreely } from "../../lib/unsaved-changes";
import { AccountSection } from "../account/AccountSection";
import { DeleteOrganizationDialog } from "./DeleteOrganizationDialog";

const DELETE_ORGANIZATION_NOTE = "Permanently removes the organization for every member.";

const LAST_ORGANIZATION_BLOCK = "You can't delete your only organization.";

interface OrganizationDeleteSectionProps {
  organization: OrganizationDto;
}

export function OrganizationDeleteSection({
  organization,
}: Readonly<OrganizationDeleteSectionProps>) {
  const deleteOrganization = useDeleteOrganization();
  const exitOrganization = useExitOrganization(organization.id, {
    pruneOnUnmount: deleteOrganization.isSuccess,
  });
  const { data: organizations } = useOrganizations();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const isAskingToLeave = useIsAskingToLeave();

  const isLastOrganization = organizations !== undefined && organizations.length <= 1;
  const block = isLastOrganization ? LAST_ORGANIZATION_BLOCK : null;

  const openConfirm = useCallback(() => {
    if (block !== null) {
      return;
    }

    setConfirmOpen(true);
  }, [block]);
  const closeConfirm = useCallback(() => setConfirmOpen(false), []);
  const finishDelete = useCallback(() => {
    setConfirmOpen(false);
    exitOrganization();
  }, [exitOrganization]);
  const { afterDone } = useAfterDone(finishDelete);

  const handleConfirm = useCallback(async () => {
    try {
      await deleteOrganization.mutateAsync({ organizationId: organization.id });
      leaveFreely();
      afterDone("Organization deleted");
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to delete organization"));
    }
  }, [afterDone, deleteOrganization, organization.id]);

  if (organization.viewerRole !== "owner") {
    return null;
  }

  return (
    <AccountSection
      description="Deleting an organization can't be undone."
      title="Delete organization"
    >
      <div className="flex flex-col items-start gap-3.5 sm:flex-row sm:items-center sm:justify-between">
        <Text className="text-row/5 text-fg-soft">{block ?? DELETE_ORGANIZATION_NOTE}</Text>

        <Button
          color="danger"
          disabled={organizations === undefined || block !== null}
          onClick={openConfirm}
          type="button"
          variant="outline"
        >
          <TrashIcon />
          Delete organization
        </Button>
      </div>

      <Presence>
        {confirmOpen && !isAskingToLeave ? (
          <DeleteOrganizationDialog
            onClose={closeConfirm}
            onConfirm={handleConfirm}
            status={deleteOrganization.status}
            organizationName={organization.name}
          />
        ) : null}
      </Presence>
    </AccountSection>
  );
}
