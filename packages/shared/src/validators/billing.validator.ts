import * as z from "zod";
import { billing } from "../constants/billing.constant.js";
import { refineSafeName } from "./safe-name.validator.js";

const billingNameSchema = refineSafeName(
  z
    .string()
    .trim()
    .min(1, "Name is required")
    .max(billing.address.NAME_MAX_LENGTH, "Name is too long"),
);

const billingCountrySchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2}$/, "Use a two-letter ISO country code");

const billingLineSchema = z
  .string()
  .trim()
  .min(1, "Required")
  .max(billing.address.LINE_MAX_LENGTH, "Too long");

const billingOptionalLineSchema = z
  .string()
  .trim()
  .max(billing.address.LINE_MAX_LENGTH, "Too long")
  .nullish()
  .transform((value) => (value === undefined || value === null || value === "" ? null : value));

const billingPostalCodeSchema = z
  .string()
  .trim()
  .min(1, "Postal code is required")
  .max(billing.address.POSTAL_CODE_MAX_LENGTH, "Postal code is too long");

export const UpdateBillingAddressBodySchema = z.object({
  name: billingNameSchema,
  country: billingCountrySchema,
  line1: billingLineSchema,
  line2: billingOptionalLineSchema,
  city: billingLineSchema,
  state: billingOptionalLineSchema,
  postalCode: billingPostalCodeSchema,
});

export type UpdateBillingAddressBody = z.infer<typeof UpdateBillingAddressBodySchema>;
