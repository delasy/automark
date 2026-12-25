"use client";

import { productLimits } from "@huglead/shared/constants";
import type { ProductDto } from "@huglead/shared/dtos";
import { useId, useRef, useState } from "react";
import { useFocusOnProblem } from "../../../hooks/useFocusOnProblem";
import { useKeepFocusWhenFull } from "../../../hooks/useKeepFocusWhenFull";
import type { TargetingForm } from "../../../hooks/useTargetingDraft";
import {
  foundCompetitor,
  typedCompetitor,
  withCompetitor,
  type Competitor,
} from "../../../lib/competitors";
import { FieldStatus, type FieldNotice } from "../../forms/FieldStatus";
import { LabeledGroup } from "../../forms/LabeledGroup";
import { CompanySearchField } from "./CompanySearchField";
import { CompetitorList } from "./CompetitorList";

const { MAX_ITEMS } = productLimits.competitors;

interface CompetitorsFieldProps {
  organizationId: string;
  product: ProductDto | null;
  targeting: TargetingForm;
}

export function CompetitorsField({
  organizationId,
  product,
  targeting,
}: Readonly<CompetitorsFieldProps>) {
  const { change, problemOf, setTyped, typed, values } = targeting;
  const { competitors } = values;
  const problem = problemOf("competitors");
  const text = typed.competitors ?? "";
  const limitId = useId();
  const statusId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<FieldNotice | null>(null);
  const isFull = competitors.length >= MAX_ITEMS;
  const isClosed = isFull && text === "";
  const groupRef = useKeepFocusWhenFull<HTMLDivElement>(isFull, isClosed);

  useFocusOnProblem(inputRef, problem);

  const add = (competitor: Competitor | null) => {
    const addition = withCompetitor(competitors, competitor, product);

    if (addition.problem === null) {
      change({ competitors: addition.competitors });
      setTyped("competitors", "");
      setNotice({ isShown: false, text: `Added ${addition.name}` });
    } else {
      setNotice({ isShown: true, text: addition.problem });
    }
  };

  const handleRemove = (index: number) => {
    setNotice({ isShown: false, text: `Removed ${competitors[index]?.name ?? ""}` });
    change({ competitors: competitors.toSpliced(index, 1) });
  };

  return (
    <LabeledGroup
      className="gap-3"
      describedBy={isFull ? limitId : undefined}
      label="Competitors"
      ref={groupRef}
    >
      {isClosed ? null : (
        <CompanySearchField
          describedBy={problem === null ? undefined : statusId}
          inputLabel="Company name, website or LinkedIn page"
          isFull={isFull}
          isInvalid={problem !== null}
          onChoose={(company) => add(foundCompetitor(company))}
          onTextChange={(next) => {
            setNotice(null);
            setTyped("competitors", next);
          }}
          onTyped={() => add(typedCompetitor(text))}
          organizationId={organizationId}
          ref={inputRef}
          text={text}
        />
      )}
      <FieldStatus
        id={statusId}
        isFull={isFull}
        limitId={limitId}
        maxItems={MAX_ITEMS}
        notice={notice}
        problem={problem}
      />
      {competitors.length === 0 ? null : (
        <CompetitorList
          competitors={competitors}
          onLastRemoved={() => inputRef.current?.focus()}
          onRemove={handleRemove}
        />
      )}
    </LabeledGroup>
  );
}
