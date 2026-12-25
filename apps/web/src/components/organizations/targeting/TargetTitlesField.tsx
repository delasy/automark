import type { TargetingForm } from "../../../hooks/useTargetingDraft";
import { typedFieldLimits } from "../../../lib/targeting-draft";
import { ChipField } from "../../forms/ChipField";

interface TargetTitlesFieldProps {
  targeting: TargetingForm;
}

export function TargetTitlesField({ targeting }: Readonly<TargetTitlesFieldProps>) {
  const { change, isReadOnly, problemOf, setTyped, typed, values } = targeting;

  return (
    <ChipField
      emptyText="Anyone can be a lead."
      itemName="job title"
      label="Job titles"
      limits={typedFieldLimits.targetTitles}
      onChange={(targetTitles) => change({ targetTitles })}
      onTextChange={(text) => setTyped("targetTitles", text)}
      placeholder="Add a job title"
      problem={problemOf("targetTitles")}
      readOnly={isReadOnly}
      text={typed.targetTitles ?? ""}
      values={values.targetTitles}
    />
  );
}
