import { MessageChannel } from "@huglead/db";
import * as z from "zod";
import { defineTool } from "./define-tool.js";
import {
  DAILY_PROMPT,
  REPORT_BACK,
  scheduleGuides,
  SENDING_PACE,
  sendingGuides,
} from "./playbook.js";

export const getPlaybookTool = defineTool({
  name: "get_playbook",
  title: "How to send, or schedule a daily run",
  description:
    "Explains how to send a message, or how the founder gets their leads every day. The topics `reply`, `direct` and `email` give the steps for each platform, who presses send, the pace, and what to report back. Call it with a message's channel before sending the first message on that channel. The topic `daily_run` gives a prompt that only reads, and the steps to schedule it in the founder's assistant. Call it when the founder wants to see new leads every day. Huglead sends nothing itself.",
  input: z.object({
    topic: z
      .enum([...Object.values(MessageChannel), "daily_run"])
      .describe(
        "reply: a public answer under the post. direct: a private message. email: an email. daily_run: show new leads every day.",
      ),
    assistant: z
      .enum(scheduleGuides.map(({ assistant }) => assistant))
      .optional()
      .describe(
        "For daily_run only: the assistant that will run it. Leave it out for the steps of all five.",
      ),
  }),
  hints: { readOnly: true, destructive: false },
  requiresPlan: true,
  sameForEveryOrganization: true,
  handler: async (_organization, { assistant, topic }) => {
    if (topic === "daily_run") {
      return {
        topic,
        prompt: DAILY_PROMPT,
        assistants: scheduleGuides.filter(
          (guide) => assistant === undefined || guide.assistant === assistant,
        ),
        next_step:
          "Agree on a time with the founder, create the schedule or walk them through the steps, and run it once to test; tell them that Huglead keeps searching every day, whether or not a schedule exists.",
      };
    }

    return {
      topic,
      ...sendingGuides[topic],
      pace: SENDING_PACE,
      report_back: REPORT_BACK,
      next_step:
        "Go through `before_sending` with the founder for the first message, send it the way `who_sends` and the platform's `steps` say, and then call record_outcomes.",
    };
  },
});
