import type { ChangelogItem } from "./index.js";

export const messageStyleEntry: ChangelogItem = {
  id: "message-style",
  title: "Write your own message template",
  description:
    "Use your own words for every lead, and see exactly what each one gets before you save.",
  version: "0.1.7",
  date: "2026-12-25",
  body: `Messages in your organization's settings now lets you choose between messages Huglead writes and your own template.

- Insert a first name, company, job title or your own name, and Huglead fills it in for each lead.
- Pick a lead to preview the exact direct message and public reply it gets.
- See how many leads can get your template, and which details are missing for the others.
- Change your mind anytime: the messages Huglead wrote before come back.
- Messages you marked as sent never change.

A lead with a missing detail gets no message, so a template without variables reaches the most people.`,
};
