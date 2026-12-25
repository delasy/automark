import type { ChangelogItem } from "./index.js";

export const leadsPageEntry: ChangelogItem = {
  id: "leads-page",
  title: "Your leads, in the app",
  description:
    "See everyone Huglead found, why each person fits, and a message you can copy and send.",
  version: "1.4.0",
  date: "2026-12-25",
  body: `Open your organization to see every lead Huglead found, with the best match first.

- Each lead shows why it was found and every signal behind it, with dates and links.
- Copy the suggested message, open the person's profile or post, and send it yourself.
- Mark a lead as sent, and your list and your assistant both show it as contacted.
- Filter the list by status to see who is ready, who replied and who became a customer.
- Details about the person and the company are there when they are known, and say so when they are not.

You need a subscription to open leads. Setting up your assistant is still on the [connect page](/connect).`,
};
