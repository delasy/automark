import type { ChangelogItem } from "./index.js";

export const launchCheckEntry: ChangelogItem = {
  id: "launch-check",
  title: "Password changes sign out other devices",
  description:
    "Change your password to sign out your other devices and disconnect every assistant you connected.",
  version: "1.2.0",
  date: "2026-12-24",
  body: `Change your password on your [account page](/account) to sign out every other device and disconnect every assistant you connected.

- Do this when you lose a device or think someone else knows your password.
- The browser you use for the change stays signed in, and other devices are signed out shortly after.
- A disconnected assistant can't read or change anything in Huglead until you connect it again.
- An email tells you that your password was changed, so you can spot a change you didn't make.

Afterwards, follow the steps on the [connect page](/connect) to reconnect each assistant you use.`,
};
