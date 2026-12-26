"use client";

import type { MessageStyleDto } from "@huglead/shared/dtos";
import type { SaveMessageStyleBody } from "@huglead/shared/validators";
import { cn } from "@huglead/ui";
import { useState } from "react";
import { useController, type Control } from "react-hook-form";
import { useDebouncedValue } from "../../../hooks/useDebouncedValue";
import { useMessagePreview } from "../../../hooks/useMessagePreview";
import { isMissing } from "../../../lib/api-response";
import {
  templateCoverage,
  templateFieldProblem,
  writtenSubject,
  type MessageStyleFormValues,
} from "../../../lib/message-style";
import type { ProductSection } from "../product/ProductSettingsPage";
import { TemplateEditor } from "./TemplateEditor";
import { TemplatePreview } from "./TemplatePreview";

const PREVIEW_DELAY_MS = 300;

interface TemplateSectionProps extends Omit<ProductSection, "product"> {
  control: Control<MessageStyleFormValues, unknown, SaveMessageStyleBody>;
  style: MessageStyleDto;
}

export function TemplateSection({
  canManage,
  control,
  isLapsed,
  organizationId,
  style,
}: Readonly<TemplateSectionProps>) {
  const [leadId, setLeadId] = useState<string | null>(null);
  const { field, fieldState } = useController({ control, name: "text" });
  const { field: subjectField, fieldState: subjectState } = useController({
    control,
    name: "subject",
  });
  const subject = useDebouncedValue(subjectField.value, PREVIEW_DELAY_MS);
  const text = useDebouncedValue(field.value, PREVIEW_DELAY_MS).trim();
  const subjectProblem = templateFieldProblem("subject", { subject, text });
  const textProblem = text === "" ? null : templateFieldProblem("text", { subject, text });
  const problem = textProblem ?? subjectProblem;
  const isReady = canManage && !isLapsed && text !== "" && problem === null;
  const { data, error, refetch } = useMessagePreview({
    isEnabled: isReady,
    leadId,
    organizationId,
    subject: writtenSubject(subject),
    text,
  });
  const preview = isReady ? data : undefined;

  const retry = () => {
    if (isMissing(error)) {
      setLeadId(null);
    } else {
      void refetch();
    }
  };

  return (
    <section
      className={cn(
        "grid gap-x-10 gap-y-6 border-t border-border p-4.5 sm:px-7 sm:py-6.5",
        canManage ? "@min-[42rem]:grid-cols-2" : null,
      )}
    >
      <TemplateEditor
        canManage={canManage}
        coverage={preview === undefined ? null : templateCoverage(preview, style.unsentLeads)}
        error={fieldState.error?.message ?? textProblem ?? undefined}
        field={field}
        style={style}
        subjectError={subjectState.error?.message ?? subjectProblem ?? undefined}
        subjectField={subjectField}
      />
      {canManage ? (
        <TemplatePreview
          chosenLeadId={leadId}
          emptyNote={previewNote({ isLapsed, problem, text })}
          hasFailed={isReady && error !== null}
          onChooseLead={setLeadId}
          onRetry={retry}
          preview={preview}
        />
      ) : null}
    </section>
  );
}

interface PreviewNoteOptions {
  isLapsed: boolean;
  problem: string | null;
  text: string;
}

function previewNote({ isLapsed, problem, text }: PreviewNoteOptions): string | null {
  if (isLapsed) {
    return "The preview comes back when your plan is active again.";
  }

  if (text === "") {
    return "Write your template to see what a lead gets.";
  }

  return problem === null ? null : "Fix the template to see what a lead gets.";
}
