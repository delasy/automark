import type { MessagePreviewDto, MessageStyleDto } from "@huglead/shared/dtos";
import { type SaveMessageStyleBody, SaveMessageStyleBodySchema } from "@huglead/shared/validators";
import * as z from "zod";
import { templateVariableLabels } from "./template-labels";

export type MessageStyleFormValues = Pick<MessageStyleDto, "mode"> & { text: string };

type TemplateReach = Pick<
  MessagePreviewDto,
  "checkedLeads" | "missing" | "reachedLeads" | "tooLongLeads"
>;

export interface TemplateCoverage {
  gaps: string[];
  isReaching: boolean;
  summary: string;
}

const LEADS_WRITTEN_PER_MINUTE = 10;
const SENT_STAYS = "Messages you marked as sent stay as they are.";

function unsentLeadCount(count: number): string {
  return count === 1 ? "1 unsent lead" : `${count} unsent leads`;
}

export function toMessageStyleFormValues({ mode, text }: MessageStyleDto): MessageStyleFormValues {
  return { mode, text: text ?? "" };
}

export const MessageStyleFormSchema: z.ZodType<SaveMessageStyleBody, MessageStyleFormValues> = z
  .custom<MessageStyleFormValues>()
  .transform(({ mode, text }) => (mode === "ai" ? { mode } : { mode, text }))
  .pipe(SaveMessageStyleBodySchema);

export function isStyleChanged(
  saved: MessageStyleFormValues,
  typed: MessageStyleFormValues,
): boolean {
  return (
    typed.mode !== saved.mode || (typed.mode === "template" && typed.text.trim() !== saved.text)
  );
}

export function templateTextProblem(text: string): string | null {
  const { error } = SaveMessageStyleBodySchema.safeParse({ mode: "template", text });
  return error?.issues[0]?.message ?? null;
}

export function templateCoverage(
  { checkedLeads, missing, reachedLeads, tooLongLeads }: TemplateReach,
  unsentLeads: number,
): TemplateCoverage | null {
  if (checkedLeads === 0) {
    return null;
  }

  const pool =
    checkedLeads < unsentLeads
      ? `your best ${unsentLeadCount(checkedLeads)}`
      : unsentLeadCount(checkedLeads);
  const gaps = missing.map(
    ({ leads, variable }) => `${templateVariableLabels[variable]} unknown for ${leads}`,
  );

  return {
    gaps: tooLongLeads === 0 ? gaps : [...gaps, `Too long for ${tooLongLeads}`],
    isReaching: reachedLeads > 0,
    summary: `${reachedLeads} of ${pool} ${reachedLeads === 1 ? "gets" : "get"} this message.`,
  };
}

export function styleSaveHint(
  { unsentLeads, unwrittenLeads }: Pick<MessageStyleDto, "unsentLeads" | "unwrittenLeads">,
  mode: MessageStyleDto["mode"],
): string {
  const writtenLeads = unsentLeads - unwrittenLeads;

  if (mode === "template") {
    return unsentLeads === 0
      ? "Every new lead gets this message."
      : `This changes the message of ${unsentLeadCount(unsentLeads)} right away. ${SENT_STAYS}`;
  }

  if (unsentLeads === 0) {
    return "Huglead writes a message for every new lead.";
  }

  const parts = [
    unwrittenLeads > 0
      ? `Huglead writes a message for ${unsentLeadCount(unwrittenLeads)}, about ${LEADS_WRITTEN_PER_MINUTE} a minute.`
      : null,
    writtenLeads > 0
      ? `${unsentLeadCount(writtenLeads)} ${writtenLeads === 1 ? "goes" : "go"} back to what Huglead wrote before.`
      : null,
    SENT_STAYS,
  ];

  return parts.filter((part) => part !== null).join(" ");
}
