import { industries, productLimits } from "@huglead/shared/constants";
import type { ProductDto } from "@huglead/shared/dtos";
import { UpdateProductBodySchema } from "@huglead/shared/validators";
import { describe, expect, it } from "vitest";
import {
  companyProfileChangesSchema,
  CompanyProfileFormSchema,
  industryOptions,
  toCompanyProfileFormValues,
  toCompanyProfileUpdate,
  toSavedProfileFormValues,
  websiteHost,
  type CompanyProfileFormValues,
} from "../../src/lib/company-profile-form";
import { productFixture } from "../support/product-fixture";

const FILLED: CompanyProfileFormValues = {
  name: "Acme",
  industry: "Software",
  description: "Reminds late payers",
  keyFeatures: ["Automatic reminders", "  "],
  socialProof: [""],
  companyLinkedinUrl: "https://www.linkedin.com/company/Acme/about",
  companyXHandle: "@acme",
  personalLinkedinUrl: "",
  personalXHandle: " ",
};

function problems(values: CompanyProfileFormValues): string[] {
  const { error } = CompanyProfileFormSchema.safeParse(values);
  return (error?.issues ?? []).map(({ path }) => path.join("."));
}

function nameShownFor(product: Partial<ProductDto>): string {
  return toCompanyProfileFormValues(productFixture(product)).name;
}

describe("CompanyProfileFormSchema", () => {
  it("drops blank rows and turns the accounts into what the api takes", () => {
    const update = toCompanyProfileUpdate(CompanyProfileFormSchema.parse(FILLED));

    expect(update).toEqual({
      name: "Acme",
      industry: "Software",
      description: "Reminds late payers",
      keyFeatures: ["Automatic reminders"],
      socialProof: [],
      ownAccounts: {
        companyLinkedinUrl: "https://linkedin.com/company/acme",
        companyXHandle: "acme",
        personalLinkedinUrl: null,
        personalXHandle: null,
      },
    });
    expect(UpdateProductBodySchema.parse(update)).toEqual(update);
  });

  it("asks for the name, the industry, the description and one key feature", () => {
    expect(problems(toCompanyProfileFormValues(null)).toSorted()).toEqual([
      "description",
      "industry",
      "keyFeatures",
      "name",
    ]);
  });

  it("points at the account it cannot read", () => {
    const values = {
      ...FILLED,
      companyLinkedinUrl: "https://linkedin.com/in/someone",
      personalXHandle: "not a handle",
    };

    expect(problems(values)).toEqual(["companyLinkedinUrl", "personalXHandle"]);
  });

  it("takes no more rows than the api does", () => {
    const { MAX_ITEMS } = productLimits.keyFeatures;
    const keyFeatures = Array.from({ length: MAX_ITEMS + 1 }, (_row, index) => `Row ${index}`);

    expect(problems({ ...FILLED, keyFeatures })).toEqual(["keyFeatures"]);
    expect(problems({ ...FILLED, keyFeatures: keyFeatures.slice(1) })).toEqual([]);
  });
});

describe("toCompanyProfileFormValues", () => {
  it("shows what is saved", () => {
    const product = productFixture({
      name: "Acme",
      industry: "Software",
      description: "Reminds late payers",
      keyFeatures: ["Automatic reminders"],
      ownAccounts: {
        companyLinkedinUrl: "https://linkedin.com/company/acme",
        companyXHandle: "acme",
        personalLinkedinUrl: "https://linkedin.com/in/jane",
        personalXHandle: "jane",
      },
    });

    expect(toCompanyProfileFormValues(product)).toEqual({
      name: "Acme",
      industry: "Software",
      description: "Reminds late payers",
      keyFeatures: ["Automatic reminders"],
      socialProof: [],
      companyLinkedinUrl: "https://linkedin.com/company/acme",
      companyXHandle: "acme",
      personalLinkedinUrl: "https://linkedin.com/in/jane",
      personalXHandle: "jane",
    });
  });

  it("asks for the name while the product only has its website's", () => {
    expect(nameShownFor({ name: "acme.example", website: "https://www.acme.example" })).toBe("");
    expect(nameShownFor({ name: "Acme", website: "https://acme.example" })).toBe("Acme");
    expect(nameShownFor({ name: "acme.example", website: null })).toBe("acme.example");
  });
});

describe("companyProfileChangesSchema", () => {
  const saved = toSavedProfileFormValues(
    productFixture({
      name: "acme.example",
      website: "https://acme.example",
      ownAccounts: {
        companyLinkedinUrl: "https://linkedin.com/company/acme",
        companyXHandle: "acme",
        personalLinkedinUrl: null,
        personalXHandle: null,
      },
    }),
  );

  function changesOf(typed: Partial<CompanyProfileFormValues>) {
    return companyProfileChangesSchema(saved).safeParse({ ...saved, ...typed });
  }

  it("takes only what changed, and asks for nothing that was never filled in", () => {
    const { data } = changesOf({ description: " Reminds late payers ", socialProof: [""] });

    expect(data).toEqual({ description: "Reminds late payers" });
    expect(UpdateProductBodySchema.parse(data)).toEqual(data);
  });

  it("sends all four accounts when one of them changed", () => {
    expect(changesOf({ companyXHandle: "", personalXHandle: "@jane" }).data).toEqual({
      ownAccounts: {
        companyLinkedinUrl: "https://linkedin.com/company/acme",
        companyXHandle: null,
        personalLinkedinUrl: null,
        personalXHandle: "jane",
      },
    });
  });

  it("does not let a filled field be emptied, and points at it", () => {
    const { error } = changesOf({ name: " ", personalXHandle: "not a handle" });

    expect(error?.issues.map(({ path }) => path.join("."))).toEqual(["name", "personalXHandle"]);
  });

  it("shows the saved name, also when it is the website's", () => {
    expect(saved.name).toBe("acme.example");
  });
});

describe("websiteHost", () => {
  it("shows a website the way people say it", () => {
    expect(websiteHost("https://www.acme.example/en")).toBe("acme.example");
  });
});

describe("industryOptions", () => {
  it("keeps a saved industry that is not on the list", () => {
    const values = (current: string) => industryOptions(current).map(({ value }) => value);

    expect(values("")).toEqual(industries);
    expect(values("Software")).toEqual(industries);
    expect(values("Falconry")).toEqual(["Falconry", ...industries]);
  });
});
