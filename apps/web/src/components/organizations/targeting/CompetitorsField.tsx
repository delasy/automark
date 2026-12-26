"use client";

import { productLimits } from "@huglead/shared/constants";
import type { CompanyMatchDto, ProductDto } from "@huglead/shared/dtos";
import { Text } from "@huglead/ui";
import { useId, useRef, useState } from "react";
import { useFocusOnProblem } from "../../../hooks/useFocusOnProblem";
import { useKeepFocusWhenFull } from "../../../hooks/useKeepFocusWhenFull";
import type { TargetingForm } from "../../../hooks/useTargetingDraft";
import {
  foundCompetitor,
  typedCompetitor,
  withCompetitor,
  withXAccount,
  type Competitor,
  type CompetitorAddition,
} from "../../../lib/competitors";
import { FieldStatus, type FieldNotice } from "../../forms/FieldStatus";
import { LabeledGroup } from "../../forms/LabeledGroup";
import { CompanySearchField } from "./CompanySearchField";
import { CompetitorList } from "./CompetitorList";

const { MAX_ITEMS } = productLimits.competitors;

const addedPart: Readonly<Record<Extract<CompetitorAddition, { problem: null }>["type"], string>> =
  {
    account: "the X account of ",
    company: "",
    page: "the LinkedIn page of ",
  };

interface CompetitorsFieldProps {
  canSearch?: boolean;
  organizationId: string;
  product: ProductDto | null;
  targeting: TargetingForm;
}

export function CompetitorsField({
  canSearch = true,
  organizationId,
  product,
  targeting,
}: Readonly<CompetitorsFieldProps>) {
  const { change, isReadOnly, problemOf, setTyped, typed, values } = targeting;
  const { competitors } = values;
  const problem = problemOf("competitors");
  const text = typed.competitors ?? "";
  const limitId = useId();
  const statusId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<FieldNotice | null>(null);
  const [pagesAdded, setPagesAdded] = useState<readonly string[]>([]);
  const isFull = competitors.length >= MAX_ITEMS;
  const isClosed = isReadOnly || (isFull && text === "");
  const groupRef = useKeepFocusWhenFull<HTMLDivElement>(isFull, isClosed);

  useFocusOnProblem(inputRef, problem);

  const show = (addition: CompetitorAddition) => {
    if (addition.problem === null) {
      const { name, type } = addition;
      change({ competitors: addition.competitors });
      setNotice({ isShown: type !== "company", text: `Added ${addedPart[type]}${name}` });
    } else {
      setNotice({ isShown: true, text: addition.problem });
    }

    return addition.problem === null;
  };

  const add = (competitor: Competitor | null, completing?: Competitor) => {
    const isAdded = show(withCompetitor(competitors, competitor, product, completing));
    const linkedinUrl = competitor?.linkedinUrl ?? null;

    if (isAdded && linkedinUrl !== null) {
      setPagesAdded((pages) => [...pages, linkedinUrl]);
    }

    return isAdded;
  };

  const addTyped = (competitor: Competitor | null) => {
    if (add(competitor)) {
      setTyped("competitors", "");
    }
  };

  const choosePage = (
    competitor: Competitor,
    company: Pick<CompanyMatchDto, "linkedinUrl" | "name">,
  ) => {
    if (add(foundCompetitor(company), competitor)) {
      groupRef.current?.focus({ preventScroll: true });
    }
  };

  const addXAccount = (competitor: Competitor, xHandle: string) => {
    if (show(withXAccount(competitors, competitor, xHandle, product))) {
      groupRef.current?.focus({ preventScroll: true });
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
          canSearch={canSearch}
          describedBy={problem === null ? undefined : statusId}
          inputLabel="Company name, website or LinkedIn page"
          isFull={isFull}
          isInvalid={problem !== null}
          onChoose={(company) => addTyped(foundCompetitor(company))}
          onTextChange={(next) => {
            setNotice(null);
            setTyped("competitors", next);
          }}
          onTyped={() => addTyped(typedCompetitor(text))}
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
      {isReadOnly && competitors.length === 0 ? (
        <Text className="text-fg-muted">No competitors yet.</Text>
      ) : null}
      {competitors.length === 0 ? null : (
        <CompetitorList
          canSearch={canSearch}
          competitors={competitors}
          isReadOnly={isReadOnly}
          isXAccountWanted={({ linkedinUrl }) =>
            linkedinUrl !== null && pagesAdded.includes(linkedinUrl)
          }
          onAddXAccount={addXAccount}
          onChoosePage={choosePage}
          onLastRemoved={() => inputRef.current?.focus()}
          onRemove={handleRemove}
          onTypeXAccount={({ linkedinUrl }) =>
            setPagesAdded((pages) => pages.filter((page) => page !== linkedinUrl))
          }
          organizationId={organizationId}
          product={product}
        />
      )}
    </LabeledGroup>
  );
}
