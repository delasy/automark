import type { BillingAddressDto } from "@huglead/shared/dtos";
import { countryName } from "./countries";

function formatLocality(address: BillingAddressDto): string {
  const region = [address.state, address.postalCode].filter(Boolean).join(" ");

  return [address.city, region].filter(Boolean).join(", ");
}

interface BillingAddressLinesProps {
  address: BillingAddressDto;
}

export function BillingAddressLines({ address }: Readonly<BillingAddressLinesProps>) {
  return (
    <address className="flex min-w-0 flex-col gap-0.5 text-row/5.25 wrap-break-word text-fg-soft not-italic">
      <span className="font-medium text-fg">{address.name}</span>
      <span>{address.line1}</span>
      {address.line2 === null || address.line2 === "" ? null : <span>{address.line2}</span>}
      <span>{formatLocality(address)}</span>
      <span>{countryName(address.country) ?? address.country}</span>
    </address>
  );
}
