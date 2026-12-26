"use client";

import { productLimits, type TemplateVariable } from "@huglead/shared/constants";
import type { MessageStyleDto } from "@huglead/shared/dtos";
import { templateToken } from "@huglead/shared/utils";
import { LabeledField, Text, Textarea } from "@huglead/ui";
import { useRef } from "react";
import type { ControllerRenderProps } from "react-hook-form";
import type { MessageStyleFormValues, TemplateCoverage } from "../../../lib/message-style";
import { Note } from "../../Note";
import { InsertVariableMenu } from "./InsertVariableMenu";

const TEXT_ID = "message-template";
const { MAX_LENGTH } = productLimits.messageTemplate;

interface TemplateEditorProps {
  canManage: boolean;
  coverage: TemplateCoverage | null;
  error: string | undefined;
  field: ControllerRenderProps<MessageStyleFormValues, "text">;
  style: MessageStyleDto;
}

export function TemplateEditor({
  canManage,
  coverage,
  error,
  field,
  style,
}: Readonly<TemplateEditorProps>) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const hasCaret = useRef(false);

  const insert = (variable: TemplateVariable) => {
    const textarea = textareaRef.current;

    if (textarea !== null) {
      const { selectionEnd, selectionStart, value } = textarea;
      const start = hasCaret.current ? selectionStart : value.length;
      const end = hasCaret.current ? selectionEnd : value.length;

      textarea.focus();
      textarea.setRangeText(templateToken(variable), start, end, "end");
      field.onChange(textarea.value);
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <LabeledField error={error} htmlFor={TEXT_ID} label="Your template">
        <Textarea
          id={TEXT_ID}
          maxLength={MAX_LENGTH}
          name={field.name}
          onBlur={field.onBlur}
          onChange={field.onChange}
          onFocus={() => {
            hasCaret.current = true;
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
