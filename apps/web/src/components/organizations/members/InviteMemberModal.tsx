"use client";

import { PaperAirplaneIcon } from "@heroicons/react/24/outline";
import { zodResolver } from "@hookform/resolvers/zod";
import type { AssignableOrganizationRole } from "@huglead/shared/dtos";
import { InviteMemberBodySchema } from "@huglead/shared/validators";
import { ErrorMessage, Field, Input, Label } from "@huglead/ui";
import { Controller, useForm } from "react-hook-form";
import { useAfterDone } from "../../../hooks/useAfterDone";
import { useInviteMember } from "../../../hooks/useInviteMember";
import { getErrorMessage } from "../../../lib/api-response";
import { failedLabel } from "../../../lib/async-labels";
import { ModalFormShell } from "../../ModalFormShell";
import { INVITE_ERROR_MESSAGES } from "./invite-error-messages";
import { RoleSelect } from "./RoleSelect";

interface InviteMemberModalProps {
  onClose: () => void;
  organizationId: string;
}

interface InviteFormValues {
  email: string;
  role: AssignableOrganizationRole;
}

export function InviteMemberModal({ onClose, organizationId }: Readonly<InviteMemberModalProps>) {
  const inviteMember = useInviteMember();

  const form = useForm<InviteFormValues>({
    resolver: zodResolver(InviteMemberBodySchema),
    mode: "onChange",
    defaultValues: { email: "", role: "member" },
  });

  const { afterDone } = useAfterDone(onClose);

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await inviteMember.mutateAsync({ organizationId, body: values });
      afterDone(`Invite sent to ${values.email}`);
    } catch (err) {
      form.setError("email", {
        message: getErrorMessage(err, "Failed to send invite", INVITE_ERROR_MESSAGES),
        type: "server",
      });
    }
  });

  const emailMessage = form.formState.errors.email?.message;

  return (
    <ModalFormShell
      description="They'll get a link to join this organization."
      disabled={inviteMember.isPending}
      doneLabel="Sent"
      failedLabel={failedLabel("send")}
      invalid={!form.formState.isValid}
      onClose={onClose}
      onSubmit={onSubmit}
      status={inviteMember.status}
      submitIcon={<PaperAirplaneIcon aria-hidden="true" className="max-sm:hidden" />}
      submitLabel={inviteMember.isPending ? "Sending…" : "Send invite"}
      title="Invite member"
    >
      <Field invalid={emailMessage !== undefined}>
        <Label>Email</Label>
        <Input
          autoComplete="off"
          autoFocus
          placeholder="name@company.com"
          type="email"
          {...form.register("email")}
        />
        {emailMessage !== undefined ? <ErrorMessage match>{emailMessage}</ErrorMessage> : null}
      </Field>

      <Field>
        <Label>Role</Label>
        <Controller
          control={form.control}
          name="role"
          render={({ field }) => (
            <RoleSelect onChange={field.onChange} value={field.value} variant="box" />
          )}
        />
      </Field>
    </ModalFormShell>
  );
}
