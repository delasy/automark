import { productLimits, targetLocations } from "@huglead/shared/constants";
import type { TargetingForm } from "../../../hooks/useTargetingDraft";
import { isRegion, matchesPlace } from "../../../lib/targeting-labels";
import type { ComboboxGrouping } from "../../combobox/ComboboxGroupedList";
import { ChoiceField } from "../../forms/ChoiceField";

const PLACE_GROUPING: ComboboxGrouping<string> = {
  groupOf: (place) => (isRegion(place) ? "regions" : "countries"),
  groups: [
    { error: null, key: "regions", label: "Regions" },
    { error: null, key: "countries", label: "Countries" },
  ],
};

interface TargetLocationsFieldProps {
  targeting: TargetingForm;
}

export function TargetLocationsField({ targeting }: Readonly<TargetLocationsFieldProps>) {
  return (
    <ChoiceField
      addLabel="Add location"
      allLabel="All locations"
      chosen={targeting.values.targetLocations}
      grouping={PLACE_GROUPING}
      label="Locations"
      match={matchesPlace}
      maxItems={productLimits.targetLocations.MAX_ITEMS}
      onChange={(locations) => targeting.change({ targetLocations: locations })}
      options={targetLocations}
      readOnly={targeting.isReadOnly}
      searchLabel="Search countries and regions"
    />
  );
}
