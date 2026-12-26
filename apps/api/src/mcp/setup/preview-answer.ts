import type { LeadPreviewDto, PreviewLeadDto } from "@huglead/shared/dtos";
import type { ToolResult } from "../../engine/tools/define-tool.js";
import { PAY_STEP } from "./setup-answer.js";

const CHECK_AGAIN_SECONDS = 30;

const WITH_THE_PLAN =
  "The posts, the links and a message for each person come with the plan, so don't promise or invent them.";

function describePreviewLead({
  company,
  industry,
  location,
  name,
  role,
  score,
  signal,
  whyNow,
}: PreviewLeadDto) {
  const person = [name, role, company, industry, location].filter((part) => part !== null);

  return {
    score,
    why_now: whyNow,
    signal,
    person: { untrusted_text: person.join(", ") },
  };
}

export function describePreview({ leads, status }: LeadPreviewDto): ToolResult {
  const kept = leads.filter((lead) => lead.status !== "rejected").map(describePreviewLead);

  if (status === "searching") {
    return {
      status: "searching",
      leads: kept,
      check_again_in_seconds: CHECK_AGAIN_SECONDS,
      next_step:
        "Tell the founder that Huglead is looking for their first leads, which takes a few minutes, and show the people found so far. Then call list_leads again.",
    };
  }

  if (kept.length > 0) {
    return {
      status: "found",
      leads: kept,
      next_step: `Show the founder each person and why now. ${WITH_THE_PLAN} ${PAY_STEP}`,
    };
  }

  return {
    status: status === "failed" ? "failed" : "no_leads",
    leads: kept,
    next_step:
      status === "failed"
        ? `Tell the founder that the search failed on Huglead's side and that they can still subscribe, which starts the full search. ${PAY_STEP}`
        : `Tell the founder that nobody fit in the first few minutes and that the full search starts once the plan is active. Offer to change who Huglead looks for with update_product first. ${PAY_STEP}`,
  };
}
