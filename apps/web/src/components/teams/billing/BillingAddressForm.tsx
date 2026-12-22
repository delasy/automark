"use client";

import type { BillingAddressDto } from "@automark/shared/dtos";
import { Input, LabeledField } from "@automark/ui";
import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useMemo } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { useUpdateBillingAddress } from "../../../hooks/useUpdateBillingAddress";
import { getErrorMessage } from "../../../lib/api-response";
import {
  BillingAddressFormSchema,
  toBillingAddressFormValues,
  toUpdateBillingAddressBody,
  type BillingAddressFormValues,
} from "./billing-address-form-schema";
import { BillingAddressSubmit, type BillingAddressFormVariant } from "./BillingAddressSubmit";
import { CountryCombobox } from "./CountryCombobox";

const FIELD_ID = {
  city: "billing-address-city",
  country: "billing-address-country",
  line1: "billing-address-line1",
  line2: "billing-address-line2",
  name: "billing-address-name",
  postalCode: "billing-address-postal-code",
  state: "billing-address-state",
} as const;

const COUNTRY_ERROR_ID = "billing-address-country-error";

interface BillingAddressFormProps {
  address: BillingAddressDto | null;
  autoFocus?: boolean;
  initialValues?: BillingAddressFormValues;
  onCancel?: () => void;
  onChange?: (values: BillingAddressFormValues) => void;
  onSaved?: (address: BillingAddressDto) => void;
  teamId: string;
  variant?: BillingAddressFormVariant;
}

export function BillingAddressForm({
  address,
  autoFocus = false,
  initialValues,
  onCancel,
  onChange,
  onSaved,
  teamId,
  variant = "save",
}: Readonly<BillingAddressFormProps>) {
  const updateAddress = useUpdateBillingAddress();

  const defaultValues = useMemo(
    () => initialValues ?? toBillingAddressFormValues(address),
    [address, initialValues],
  );

  const form = useForm<BillingAddressFormValues>({
    resolver: zodResolver(BillingAddressFormSchema),
    mode: "onChange",
    defaultValues,
  });

  const { errors, isDirty, isValid } = form.formState;
  const hasLine1Text = useWatch({
    control: form.control,
    name: "line1",
    compute: (value) => value.trim().length > 0,
  });

  const expanded = variant === "continue" || address !== null || hasLine1Text;

  useEffect(() => {
    if (autoFocus) {
      form.setFocus("name");
    }
  }, [autoFocus, form]);

  useEffect(() => {
    if (onChange === undefined) {
      return undefined;
    }

    return form.subscribe({
      formState: { values: true },
      callback: ({ values }) => onChange(values),
    });
  }, [form, onChange]);

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      const saved = await updateAddress.mutateAsync({
        teamId,
        update: toUpdateBillingAddressBody(values),
      });

      if (variant === "save") {
        toast.success("Billing address saved");
      }

      form.reset(toBillingAddressFormValues(saved));
      onSaved?.(saved);
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to save billing address"));
    }
  });

  return (
    <form className="flex flex-col gap-4" onSubmit={onSubmit}>
      <LabeledField error={errors.name?.message} htmlFor={FIELD_ID.name} label="Name or company">
        <Input
          autoComplete="name"
          id={FIELD_ID.name}
          placeholder="Cardholder or company name"
          type="text"
          {...form.register("name")}
        />
      </LabeledField>

      <LabeledField error={errors.line1?.message} htmlFor={FIELD_ID.line1} label="Address line 1">
        <Input
          autoComplete="address-line1"
          id={FIELD_ID.line1}
          placeholder="Start typing your street address"
          type="text"
          {...form.register("line1")}
        />
      </LabeledField>

      {expanded ? (
        <>
          <LabeledField
            error={errors.line2?.message}
            htmlFor={FIELD_ID.line2}
            label="Address line 2"
          >
            <Input
              autoComplete="address-line2"
              id={FIELD_ID.line2}
              placeholder="Apartment, suite, etc. (optional)"
              type="text"
              {...form.register("line2")}
            />
          </LabeledField>

          <div className="grid gap-4 sm:grid-cols-2">
            <LabeledField error={errors.city?.message} htmlFor={FIELD_ID.city} label="City">
              <Input
                autoComplete="address-level2"
                id={FIELD_ID.city}
                type="text"
                {...form.register("city")}
              />
            </LabeledField>

            <LabeledField
              error={errors.state?.message}
              htmlFor={FIELD_ID.state}
              label={
                <>
                  State or region <span className="font-normal text-fg-muted">Optional</span>
                </>
              }
            >
              <Input
                autoComplete="address-level1"
                id={FIELD_ID.state}
                type="text"
                {...form.register("state")}
              />
            </LabeledField>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <LabeledField
              error={errors.postalCode?.message}
              htmlFor={FIELD_ID.postalCode}
              label="Postal code"
            >
              <Input
                autoComplete="postal-code"
                id={FIELD_ID.postalCode}
                type="text"
                {...form.register("postalCode")}
              />
            </LabeledField>

            <LabeledField
              error={errors.country?.message}
              errorId={COUNTRY_ERROR_ID}
              htmlFor={FIELD_ID.country}
              label="Country"
            >
              <Controller
                control={form.control}
                name="country"
                render={({ field }) => (
                  <CountryCombobox
                    disabled={updateAddress.isPending}
                    errorId={COUNTRY_ERROR_ID}
                    id={FIELD_ID.country}
                    invalid={errors.country?.message !== undefined}
                    onBlur={field.onBlur}
                    onChange={field.onChange}
                    value={field.value}
                  />
                )}
              />
            </LabeledField>
          </div>

          <BillingAddressSubmit
            isDirty={isDirty}
            isPending={updateAddress.isPending}
            isValid={isValid}
            onCancel={onCancel}
            variant={variant}
          />
        </>
      ) : null}
    </form>
  );
}
