import { describe, expect, it } from "vitest";
import {
  messageLink,
  signalLabel,
  sourceLinkLabel,
  sourceNameList,
} from "../../src/lib/lead-labels";

describe("signalLabel", () => {
  it("names the place of what a person wrote, and not of an event", () => {
    expect(signalLabel({ kind: "asking", source: "x" })).toBe("Asked on X");
    expect(signalLabel({ kind: "hiring", source: "linkedin" })).toBe("Hiring");
  });
});

describe("sourceNameList", () => {
  it("names the places in one phrase", () => {
    expect(sourceNameList(["linkedin", "reddit", "x"])).toBe("LinkedIn, Reddit and X");
    expect(sourceNameList(["reddit"])).toBe("Reddit");
  });
});

describe("sourceLinkLabel", () => {
  it("names the site a link opens, except for a page anywhere on the web", () => {
    expect(sourceLinkLabel("reddit")).toBe("Open on Reddit");
    expect(sourceLinkLabel("web")).toBe("Open page");
  });
});

describe("messageLink", () => {
  it("opens the place to write to, and an email with its subject filled in", () => {
    const direct = { channel: "direct", sendTo: "https://x.com/robin", subject: null } as const;
    const email = { channel: "email", sendTo: "robin@orbit.example" } as const;

    expect(messageLink(direct)?.href).toBe("https://x.com/robin");
    expect(messageLink({ ...email, subject: "Two & more?" })?.href).toBe(
      "mailto:robin@orbit.example?subject=Two%20%26%20more%3F",
    );
    expect(messageLink({ ...email, subject: null })?.href).toBe(
      "mailto:robin@orbit.example?subject=",
    );
    expect(messageLink({ ...direct, sendTo: null })).toBeNull();
  });
});
