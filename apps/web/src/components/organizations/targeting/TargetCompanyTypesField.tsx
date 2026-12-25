import { companyTypes } from "@huglead/shared/constants";
import type { TargetingForm } from "../../../hooks/useTargetingDraft";
import { ToggleField } from "../../forms/ToggleField";

interface TargetCompanyTypesFieldProps {
  targeting: TargetingForm;
}

export function TargetCompanyTypesField({ targeting }: Readonly<TargetCompanyTypesFieldProps>) {
  return (
    <ToggleField
      allLabel="All types"
      chosen={targeting.values.targetCompanyTypes}
      label="Company types"
      onChange={(targetCompanyTypes) => targeting.change({ targetCompanyTypes })}
      options={companyTypes}
      readOnly={targeting.isReadOnly}
    />
  );
}
