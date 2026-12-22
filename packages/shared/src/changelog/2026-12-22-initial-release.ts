import type { ChangelogItem } from "./index.js";

export const initialReleaseEntry: ChangelogItem = {
  id: "initial-release",
  title: "Initial release",
  description: "Automark is live: sign up, create a team, invite your teammates and pick a plan.",
  version: "1.0.0",
  date: "2026-12-22",
  body: `Automark is live.

- Sign up with a password, a magic link or Google.
- Create a team, invite teammates and give each one a role.
- Compare plans on the [pricing page](/pricing), then subscribe and manage billing from team settings.`,
};
