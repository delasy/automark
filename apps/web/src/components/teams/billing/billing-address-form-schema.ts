import { billing } from "@automark/shared/constants";
import type { BillingAddressDto } from "@automark/shared/dtos";
import { refineSafeName, type UpdateBillingAddressBody } from "@automark/shared/validators";
import * as z from "zod";

export const BillingAddressFormSchema = z.object({
  name: refineSafeName(
    z.string().trim().min(1, "Name is required").max(billing.address.NAME_MAX_LENGTH, "Too long"),
  ),
  country: z
    .string()
    .trim()
    .toUpperCase()
    .min(1, "Select a country")
    .regex(/^[A-Z]{2}$/, "Use a two-letter ISO country code"),
  line1: z
    .string()
    .trim()
    .min(1, "Address is required")
    .max(billing.address.LINE_MAX_LENGTH, "Too long"),
  line2: z.string().trim().max(billing.address.LINE_MAX_LENGTH, "Too long"),
  city: z
    .string()
    .trim()
    .min(1, "City is required")
    .max(billing.address.LINE_MAX_LENGTH, "Too long"),
  state: z.string().trim().max(billing.address.LINE_MAX_LENGTH, "Too long"),
  postalCode: z
    .string()
    .trim()
    .min(1, "Postal code is required")
    .max(billing.address.POSTAL_CODE_MAX_LENGTH, "Too long"),
});

export type BillingAddressFormValues = z.infer<typeof BillingAddressFormSchema>;

export const EMPTY_BILLING_ADDRESS_FORM: BillingAddressFormValues = {
  name: "",
  country: "",
  line1: "",
  line2: "",
  city: "",
  state: "",
  postalCode: "",
};

export function toBillingAddressFormValues(
  address: BillingAddressDto | null,
): BillingAddressFormValues {
  if (address === null) {
    return EMPTY_BILLING_ADDRESS_FORM;
  }

  return {
    name: address.name,
    country: address.country,
    line1: address.line1,
    line2: address.line2 ?? "",
    city: address.city,
    state: address.state ?? "",
    postalCode: address.postalCode,
  };
}

export function toUpdateBillingAddressBody(
  values: BillingAddressFormValues,
): UpdateBillingAddressBody {
  return {
    name: values.name,
    country: values.country,
    line1: values.line1,
    line2: values.line2 === "" ? null : values.line2,
    city: values.city,
    state: values.state === "" ? null : values.state,
    postalCode: values.postalCode,
  };
}
