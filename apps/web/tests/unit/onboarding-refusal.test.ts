import { errors, httpStatus } from "@huglead/shared/constants";
import { describe, expect, it } from "vitest";
import { ApiError } from "../../src/lib/api-response";
import { onboardingRefusalOf, refusalHelp } from "../../src/lib/onboarding-refusal";

describe("onboardingRefusalOf", () => {
  it.each([
    [errors.ORGANIZATION_LIMIT_REACHED, "organization_limit"],
    [errors.WEBSITE_NOT_FOUND, "not_found"],
    [errors.WEBSITE_NOT_PUBLIC, "not_public"],
    [errors.CONFLICT, null],
  ])("reads %s as %s", (message, refusal) => {
    expect(onboardingRefusalOf(new ApiError(message, httpStatus.BAD_REQUEST))).toBe(refusal);
  });

  it("knows no refusal in an error that is not the api's", () => {
    expect(onboardingRefusalOf(new Error(errors.WEBSITE_NOT_FOUND))).toBeNull();
  });
});

describe("refusalHelp", () => {
  it("offers the form for every refusal but the one no form can solve", () => {
    const withoutForm = Object.entries(refusalHelp).filter(([, help]) => !help.offersForm);

    expect(withoutForm.map(([refusal]) => refusal)).toEqual(["organization_limit"]);
  });

  it("never carries a website that is not public into the form", () => {
    expect(refusalHelp.not_public.keepsWebsite).toBe(false);
  });
});
