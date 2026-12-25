import { UpdateProductBodySchema } from "@huglead/shared/validators";
import { describe, expect, it } from "vitest";
import { CompanyGoalsFormSchema, toCompanyGoalsFormValues } from "../../src/lib/company-goals-form";
import { productFixture } from "../support/product-fixture";

describe("the goals form", () => {
  it("shows what is saved, and saves it as the api takes it", () => {
    const values = toCompanyGoalsFormValues(
      productFixture({
        campaignGoal: "meetings",
        painPoints: ["Clients pay late"],
        tone: "direct",
      }),
    );
    const goals = CompanyGoalsFormSchema.parse({
      ...values,
      painPoints: [...values.painPoints, " "],
    });

    expect(goals).toEqual({
      campaignGoal: "meetings",
      painPoints: ["Clients pay late"],
      tone: "direct",
    });
    expect(UpdateProductBodySchema.parse(goals)).toEqual(goals);
  });

  it("asks for a goal and a tone, but not for pain points", () => {
    for (const product of [null, productFixture()]) {
      const { error } = CompanyGoalsFormSchema.safeParse(toCompanyGoalsFormValues(product));

      expect(error?.issues.map(({ path }) => path.join("."))).toEqual(["campaignGoal", "tone"]);
    }
  });
});
