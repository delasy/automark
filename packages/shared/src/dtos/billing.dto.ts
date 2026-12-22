import type { BillingAddress } from "@automark/db";
import * as z from "zod";

export const BillingAddressSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  country: z.string(),
  line1: z.string(),
  line2: z.string().nullable(),
  city: z.string(),
  state: z.string().nullable(),
  postalCode: z.string(),
  updatedAt: z.string(),
});

export type BillingAddressDto = z.infer<typeof BillingAddressSchema>;

export const BillingSchema = z.object({
  address: BillingAddressSchema.nullable(),
});

export type BillingDto = z.infer<typeof BillingSchema>;

export const BillingResponseSchema = z.object({
  success: z.literal(true),
  data: BillingSchema,
});

export type BillingResponse = z.infer<typeof BillingResponseSchema>;

export const BillingAddressResponseSchema = z.object({
  success: z.literal(true),
  data: BillingAddressSchema,
});

export type BillingAddressResponse = z.infer<typeof BillingAddressResponseSchema>;

export function toBillingAddressDto(address: BillingAddress): BillingAddressDto {
  return {
    id: address.id,
    name: address.name,
    country: address.country,
    line1: address.line1,
    line2: address.line2,
    city: address.city,
    state: address.state,
    postalCode: address.postalCode,
    updatedAt: address.updatedAt.toISOString(),
  };
}

export interface BillingViewInput {
  address: BillingAddress | null;
}

export function toBillingDto(input: BillingViewInput): BillingDto {
  return {
    address: input.address === null ? null : toBillingAddressDto(input.address),
  };
}
