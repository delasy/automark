import { describe, expect, it } from "vitest";
import { removableProfileUrl } from "../../../src/engine/person-lookup.js";

describe("removableProfileUrl", () => {
  it.each([
    ["https://www.linkedin.com/in/Robin-Example/?trk=x", "https://linkedin.com/in/robin-example"],
    [
      "https://de.linkedin.com/in/robin-example/recent-activity/all/",
      "https://linkedin.com/in/robin-example",
    ],
    ["https://www.linkedin.com/in/ACoAAExampleRobin", "https://linkedin.com/in/ACoAAExampleRobin"],
    ["https://www.linkedin.com/in/robín-例", "https://linkedin.com/in/rob%c3%adn-%e4%be%8b"],
    [
      "https://www.linkedin.com/in/robin-o%E2%80%99example-12345",
      "https://linkedin.com/in/robin-o%e2%80%99example-12345",
    ],
    [
      "https://www.linkedin.com/in/robin-example%2C-phd-12345",
      "https://linkedin.com/in/robin-example%2c-phd-12345",
    ],
    [
      "https://www.linkedin.com/in/robin\u2013example-12345",
      "https://linkedin.com/in/robin%e2%80%93example-12345",
    ],
    [
      "https://www.linkedin.com/in/robin-\u{1F44B}\u{1F3FD}",
      "https://linkedin.com/in/robin-%f0%9f%91%8b%f0%9f%8f%bd",
    ],
    [
      "https://www.linkedin.com/in/robin-\u{1F469}\u200D\u{1F4BB}",
      "https://linkedin.com/in/robin-%f0%9f%91%a9%e2%80%8d%f0%9f%92%bb",
    ],
    ["https://twitter.com/Robin_Example", "https://x.com/robin_example"],
    ["https://x.com/robin_example/status/1?s=20", "https://x.com/robin_example"],
    ["https://old.reddit.com/u/Robin-Example", "https://reddit.com/user/robin-example"],
    [" https://www.reddit.com/user/robin_example/ ", "https://reddit.com/user/robin_example"],
  ])("accepts %j as %s", async (link, profileUrl) => {
    await expect(removableProfileUrl(link)).resolves.toBe(profileUrl);
  });

  it.each([
    ["nothing", ""],
    ["a handle", "@robin_example"],
    ["a link without https://", "linkedin.com/in/robin-example"],
    ["an email address", "mailto:robin@orbit.example"],
    ["a LinkedIn post", "https://www.linkedin.com/posts/robin-example_studio-activity-71-AbCd"],
    ["a LinkedIn feed link", "https://www.linkedin.com/feed/update/urn:li:activity:71"],
    ["a company page", "https://www.linkedin.com/company/orbit"],
    ["LinkedIn without a profile", "https://www.linkedin.com/in/"],
    ["an X post without its author", "https://x.com/i/web/status/1"],
    ["an X page", "https://x.com/search?q=robin"],
    ["X without a profile", "https://x.com"],
    ["a subreddit post", "https://www.reddit.com/r/orbit/comments/1abc/robin"],
    ["the reader's own Reddit profile", "https://www.reddit.com/user/me/"],
    ["an unknown site", "https://forum.example/user/robin"],
    ["a site that only looks like LinkedIn", "https://linkedin.com.example/in/robin-example"],
  ])("refuses %s, even when confirmed", async (_case, link) => {
    await expect(removableProfileUrl(link)).resolves.toBeNull();
    await expect(removableProfileUrl(link, async () => true)).resolves.toBeNull();
  });
});
