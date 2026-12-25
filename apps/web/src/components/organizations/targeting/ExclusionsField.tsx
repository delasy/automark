import type { TargetingForm } from "../../../hooks/useTargetingDraft";
import { typedFieldLimits } from "../../../lib/targeting-draft";
import { ChipField } from "../../forms/ChipField";

interface ExclusionsFieldProps {
  targeting: TargetingForm;
}

export function ExclusionsField({ targeting }: Readonly<ExclusionsFieldProps>) {
  const { change, isReadOnly, problemOf, setTyped, typed, values } = targeting;

  return (
    <ChipField
      emptyText="Nobody is skipped."
      itemName="company or word"
      label="Companies and words"
      limits={typedFieldLimits.exclusions}
      onChange={(exclusions) => change({ exclusions })}
      onTextChange={(text) => setTyped("exclusions", text)}
      placeholder="Add a company or word"
      problem={problemOf("exclusions")}
      readOnly={isReadOnly}
      text={typed.exclusions ?? ""}
      values={values.exclusions}
    />
  );
}
