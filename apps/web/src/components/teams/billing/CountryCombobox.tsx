"use client";

import { cn } from "@huglead/ui";
import { useCombobox, useComboboxPopup } from "../../../hooks/useCombobox";
import { ComboboxMatch } from "../../combobox/ComboboxMatch";
import { ComboboxShell, type ComboboxSize } from "../../combobox/ComboboxShell";
import { COUNTRIES, countryName, type Country } from "./countries";

function matchCountry(country: Country, needle: string): boolean {
  return (
    country.name.toLowerCase().includes(needle) || country.code.toLowerCase().startsWith(needle)
  );
}

function countryCode(country: Country): string {
  return country.code;
}

interface CountryComboboxProps {
  disabled?: boolean;
  errorId?: string;
  id?: string;
  invalid?: boolean;
  onBlur?: () => void;
  onChange: (code: string) => void;
  placeholder?: string;
  size?: ComboboxSize;
  value: string;
}

export function CountryCombobox({
  disabled,
  errorId,
  id,
  invalid,
  onBlur,
  onChange,
  placeholder = "None selected",
  size,
  value,
}: Readonly<CountryComboboxProps>) {
  const popup = useComboboxPopup({ onBlur, onChange });

  const selectedName = value === "" ? undefined : countryName(value);

  const combobox = useCombobox({
    getValue: countryCode,
    items: COUNTRIES,
    match: matchCountry,
    onSelect: popup.select,
    open: popup.open,
    query: popup.query,
  });

  return (
    <ComboboxShell
      ariaLabel="Country"
      combobox={combobox}
      disabled={disabled}
      errorId={errorId}
      getValue={countryCode}
      id={id}
      invalid={invalid}
      popup={popup}
      renderOption={(country, query) => (
        <span className="min-w-0 wrap-break-word">
          <ComboboxMatch query={query} text={country.name} />
        </span>
      )}
      searchLabel="Search countries"
      searchPlaceholder="Search countries…"
      size={size}
      triggerContent={
        <span
          className={cn(
            "min-w-0 text-left wrap-break-word",
            selectedName === undefined ? "text-fg-subtle" : null,
          )}
        >
          {selectedName ?? placeholder}
        </span>
      }
      value={value}
    />
  );
}
