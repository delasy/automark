"use client";

import { productLimits, type TemplateVariable } from "@huglead/shared/constants";
import type { MessageStyleDto } from "@huglead/shared/dtos";
import { templateToken } from "@huglead/shared/utils";
import { Input, LabeledField, Text, Textarea } from "@huglead/ui";
import { useRef } from "react";
import type { ControllerRenderProps } from "react-hook-form";
import type { MessageStyleFormValues, TemplateCoverage } from "../../../lib/message-style";
import { OptionalLabel } from "../../forms/OptionalLabel";
import { Note } from "../../Note";
import { InsertVariableMenu } from "./InsertVariableMenu";

const SUBJECT_ID = "message-subject";
const TEXT_ID = "message-template";
const { MAX_LENGTH, SUBJECT_MAX_LENGTH } = productLimits.messageTemplate;

interface TemplateEditorProps {
  canManage: boolean;
  coverage: TemplateCoverage | null;
  error: string | undefined;
  field: ControllerRenderProps<MessageStyleFormValues, "text">;
  style: MessageStyleDto;
  subjectError: string | undefined;
  subjectField: ControllerRenderProps<MessageStyleFormValues, "subject">;
}

export function TemplateEditor({
  canManage,
  coverage,
  error,
  field,
  style,
  subjectError,
  subjectField,
}: Readonly<TemplateEditorProps>) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const subjectRef = useRef<HTMLInputElement>(null);
  const lastFocused = useRef<"subject" | "text" | null>(null);

  const insert = (variable: TemplateVariable) => {
    const isSubject = lastFocused.current === "subject";
    const input = isSubject ? subjectRef.current : textareaRef.current;

    if (input !== null) {
      const { length } = input.value;
      const hasCaret = lastFocused.current !== null;
      const start = hasCaret ? (input.selectionStart ?? length) : length;
      const end = hasCaret ? (input.selectionEnd ?? length) : length;

      input.focus();
      input.setRangeText(templateToken(variable), start, end, "end");
      (isSubject ? subjectField : field).onChange(input.value);
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <LabeledField
        error={subjectError}
        htmlFor={SUBJECT_ID}
        label={<OptionalLabel>Email subject</OptionalLabel>}
      >
        <Input
          id={SUBJECT_ID}
          maxLength={SUBJECT_MAX_LENGTH}
          name={subjectField.name}
          onBlur={subjectField.onBlur}
          onChange={subjectField.onChange}
          onFocus={() => {
            lastFocused.current = "subject";
          }}
          placeholder="Late payments at {company}"
          ref={(input) => {
            subjectRef.current = input;
            subjectField.ref(input);
          }}
          value={subjectField.value}
        />
        <Text className="text-dense/4.5 text-fg-muted">
          If a detail in it is unknown, the email has no subject.
        </Text>
      </LabeledField>

      <LabeledField error={error} htmlFor={TEXT_ID} label="Your template">
        <Textarea
          id={TEXT_ID}
          maxLength={MAX_LENGTH}
          name={field.name}
          onBlur={field.onBlur}
          onChange={field.onChange}
          onFocus={() => {
            lastFocused.current = "text";
          }}
          placeholder="Hey, saw your post about this. How are you handling it today?"
          ref={(textarea) => {
            textareaRef.current = textarea;
            field.ref(textarea);
          }}
          rows={9}
          value={field.value}
        />
      </LabeledField>

      <div className="flex items-center justify-between gap-3">
        {canManage ? <InsertVariableMenu onInsert={insert} style={style} /> : null}
        <Text className="ml-auto text-dense/4.5 text-fg-muted tabular-nums">
          {field.value.length} / {MAX_LENGTH}
        </Text>
      </div>

      {canManage ? (
        <Text className="text-dense/4.5 text-fg-muted">
          Write {"{first_name|there}"} to say “there” when the first name is unknown.
        </Text>
      ) : null}

      {coverage === null ? null : <TemplateCoverageNote coverage={coverage} />}
    </div>
  );
}

interface TemplateCoverageNoteProps {
  coverage: TemplateCoverage;
}

function TemplateCoverageNote({
  coverage: { gaps, isReaching, summary },
}: Readonly<TemplateCoverageNoteProps>) {
  const details =
    gaps.length === 0
      ? null
      : `${gaps.join(". ")}. Those leads get no message, never one with a gap.`;

  return (
    <div role="status">
      {isReaching ? (
        <>
          <Text className="font-medium text-fg">{summary}</Text>
          {details === null ? null : <Text className="mt-0.5 text-fg-muted">{details}</Text>}
        </>
      ) : (
        <Note tone="warning">
          {summary} {details}
        </Note>
      )}
    </div>
  );
}
