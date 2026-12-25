import type { TemplateVariable } from "@huglead/shared/constants";
import type { MessageChannel, TemplateIssueDto } from "@huglead/shared/dtos";

export const templateVariableLabels: Record<TemplateVariable, string> = {
  first_name: "First name",
  last_name: "Last name",
  company: "Company",
  job_title: "Job title",
  sender_name: "Sender's name",
};

const channelWithArticle: Record<MessageChannel, string> = {
  direct: "a direct message",
  reply: "a public reply",
  email: "an email",
};

const partList = new Intl.ListFormat("en-GB", { style: "long", type: "conjunction" });

function missingLines(missing: TemplateIssueDto["missing"]): string[] {
  const leadParts = missing.filter((variable) => variable !== "sender_name");
  const lines =
    leadParts.length === 0
      ? []
      : [
          `Your template needs this lead's ${partList.format(
            leadParts.map((variable) => templateVariableLabels[variable].toLowerCase()),
          )}, which Huglead doesn't know.`,
        ];

  return leadParts.length === missing.length
    ? lines
    : [...lines, "Your template needs the sender's name, and the organization's owner has none."];
}

export function templateIssueLines({ missing, tooLong }: TemplateIssueDto): string[] {
  return [
    ...missingLines(missing),
    ...tooLong.map(
      ({ channel, length, maxLength }) =>
        `Too long for ${channelWithArticle[channel]}: ${length} of ${maxLength} characters.`,
    ),
  ];
}
