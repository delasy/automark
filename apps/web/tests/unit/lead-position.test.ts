import { describe, expect, it } from "vitest";
import { leadPosition, noRecipientNote } from "../../src/lib/lead-position";

describe("leadPosition", () => {
  it.each([
    [{ company: "Orbit", name: "Robin", role: "Owner" }, "Owner\u00a0\u00b7 Orbit"],
    [
      { company: "Orbit Studio", name: "Robin", role: "Owner at ORBIT studio" },
      "Owner at ORBIT studio",
    ],
    [{ company: "Orbit Pty Ltd.", name: "Robin", role: "Owner at Orbit" }, "Owner at Orbit"],
    [
      { company: "Orbit", name: "Robin", role: "Orbital engineer" },
      "Orbital engineer\u00a0\u00b7 Orbit",
    ],
    [{ company: "+++", name: "Robin", role: "Owner" }, "Owner\u00a0\u00b7 +++"],
    [{ company: "Orbit", name: "Robin", role: null }, "Orbit"],
    [{ company: null, name: "Robin", role: "Owner" }, "Owner"],
    [{ company: null, name: "Robin", role: null }, null],
    [{ company: "Orbit", name: "Orbit", role: null }, "Company"],
    [{ company: "Orbit", name: "Orbit", role: "Tools for studios" }, "Tools for studios"],
  ])("says once who %o is", (lead, position) => {
    expect(leadPosition(lead)).toBe(position);
  });
});

describe("noRecipientNote", () => {
  it("says where to look for a person, at the company when it is known", () => {
    expect(noRecipientNote({ company: "Orbit" })).toMatch(/at Orbit\.$/);
    expect(noRecipientNote({ company: null })).toMatch(/signal below/);
  });
});
