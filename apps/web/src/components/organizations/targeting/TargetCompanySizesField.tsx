import { companySizes } from "@huglead/shared/constants";
import type { TargetingForm } from "../../../hooks/useTargetingDraft";
import { companySizeLabel } from "../../../lib/targeting-labels";
import { ToggleField } from "../../forms/ToggleField";

interface TargetCompanySizesFieldProps {
  targeting: TargetingForm;
}

export function TargetCompanySizesField({ targeting }: Readonly<TargetCompanySizesFieldProps>) {
  return (
    <ToggleField
      allLabel="All sizes"
      chosen={targeting.values.targetCompanySizes}
      label={
        <>
          Company sizes{" "}
          <span className="ml-0.5 text-dense/none font-normal text-fg-muted">Employees</span>
        </>
      }
      labelOf={companySizeLabel}
      onChange={(targetCompanySizes) => targeting.change({ targetCompanySizes })}
      options={companySizes}
      readOnly={targeting.isReadOnly}
    />
  );
}
