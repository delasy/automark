"use client";

import type { AssignableTeamRole, TeamRole } from "@automark/shared/dtos";
import { InviteMemberBodySchema } from "@automark/shared/validators";
import { ErrorMessage, Field, Input, Label, TextLink } from "@automark/ui";
import { PaperAirplaneIcon } from "@heroicons/react/24/outline";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { useAfterDone } from "../../../hooks/useAfterDone";
import { useInviteMember } from "../../../hooks/useInviteMember";
import { getErrorMessage } from "../../../lib/api-response";
import { failedLabel } from "../../../lib/async-labels";
import {
  getPlanCapNotice,
  getPlanCapRefusal,
  isPlanLimitReachedError,
  planLimitUpgradeLink,
  type PlanLimitUpgrade,
} from "../../../lib/plan-limit.util";
import { ModalFormShell } from "../../ModalFormShell";
import { INVITE_ERROR_MESSAGES } from "./invite-error-messages";
import { RoleSelect } from "./RoleSelect";

const PLAN_CAP_ERROR = "planCap";

interface InviteMemberModalProps {
  onClose: () => void;
  teamId: string;
  teamSlug: string;
  viewerRole: TeamRole;
}

interface InviteFormValues {
  email: string;
  role: AssignableTeamRole;
}

interface PlanCapUpgradeLinkProps {
  teamSlug: string;
  upgrade: PlanLimitUpgrade;
}

function PlanCapUpgradeLink({ teamSlug, upgrade }: Readonly<PlanCapUpgradeLinkProps>) {
  const link = planLimitUpgradeLink(upgrade, teamSlug);

  return link === null ? null : (
    <TextLink className="self-start text-sm" href={link.href}>
      {link.label}
    </TextLink>
  );
}

export function InviteMemberModal({
  onClose,
  teamId,
  teamSlug,
  viewerRole,
}: Readonly<InviteMemberModalProps>) {
  const inviteMember = useInviteMember();
  const [capUpgrade, setCapUpgrade] = useState<PlanLimitUpgrade>("none");

  const form = useForm<InviteFormValues>({
    resolver: zodResolver(InviteMemberBodySchema),
    mode: "onChange",
    defaultValues: { email: "", role: "member" },
  });

  const { afterDone } = useAfterDone(onClose);

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await inviteMember.mutateAsync({ teamId, body: values });
      afterDone(`Invite sent to ${values.email}`);
    } catch (err) {
      if (isPlanLimitReachedError(err)) {
        const notice = getPlanCapNotice("members", viewerRole, getPlanCapRefusal(err));

        setCapUpgrade(notice.upgrade);
        form.setError("email", { message: notice.message, type: PLAN_CAP_ERROR });
        return;
      }

      form.setError("email", {
        message: getErrorMessage(err, "Failed to send invite", INVITE_ERROR_MESSAGES),
        type: "server",
      });
    }
  });

  const emailError = form.formState.errors.email;
  const emailMessage = emailError?.message;

  return (
    <ModalFormShell
      description="They'll get a link to join this team."
      disabled={inviteMember.isPending}
      doneLabel="Sent"
      failedLabel={failedLabel("send")}
      invalid={!form.formState.isValid}
      onClose={onClose}
      onSubmit={onSubmit}
      status={inviteMember.status}
      submitIcon={<PaperAirplaneIcon aria-hidden="true" className="size-4" />}
      submitLabel={inviteMember.isPending ? "Sending…" : "Send invite"}
      title="Invite member"
    >
      <Field invalid={emailMessage !== undefined}>
        <Label>Email</Label>
        <Input
          autoComplete="off"
          autoFocus
          placeholder="teammate@company.com"
          type="email"
          {...form.register("email")}
        />
        {emailMessage !== undefined ? <ErrorMessage match>{emailMessage}</ErrorMessage> : null}
        <PlanCapUpgradeLink
          teamSlug={teamSlug}
          upgrade={emailError?.type === PLAN_CAP_ERROR ? capUpgrade : "none"}
        />
      </Field>

      <Field>
        <Label>Role</Label>
        <Controller
          control={form.control}
          name="role"
          render={({ field }) => <RoleSelect onChange={field.onChange} value={field.value} />}
        />
      </Field>
    </ModalFormShell>
  );
}
