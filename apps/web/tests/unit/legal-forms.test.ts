import { describe, expect, it } from "vitest";
import { companyNameKey, isLegalForm, mayBecomeLegalForm } from "../../src/lib/legal-forms";

describe("legal forms", () => {
  it.each(["Inc", "inc.", "S.A.", "GmbH & Co. KG", "A/S"])("knows %s", (form) => {
    expect(isLegalForm(form)).toBe(true);
    expect(mayBecomeLegalForm(form.slice(0, 1))).toBe(true);
  });

  it.each(["Incubator", "Studio", ""])("does not take %j for one", (word) => {
    expect(isLegalForm(word)).toBe(false);
  });
});

describe("companyNameKey", () => {
  it.each([
    ["Globex", "GLOBEX"],
    ["Globex", "Globex, Inc."],
    ["Globex", "Globex Inc"],
    ["Globex", "globex  gmbh & co. kg"],
    ["Globex Studio", "Globex  Studio Pty Ltd"],
    ["Globex", "\uff27\uff4c\uff4f\uff42\uff45\uff58"],
  ])("treats %j and %j as the same company", (left, right) => {
    expect(companyNameKey(left)).toBe(companyNameKey(right));
  });

  it.each([
    ["Globex", "Globex Studio"],
    ["Co Design", "Design"],
    ["Inc", "Ltd"],
    ["Globex Co Design", "Globex"],
  ])("keeps %j and %j apart", (left, right) => {
    expect(companyNameKey(left)).not.toBe(companyNameKey(right));
  });
});
