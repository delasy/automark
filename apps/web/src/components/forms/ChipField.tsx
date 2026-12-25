"use client";

import { Button, Input, Text } from "@huglead/ui";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import { useAfterPress } from "../../hooks/useAfterPress";
import { useFocusOnProblem } from "../../hooks/useFocusOnProblem";
import { useKeepFocusWhenFull } from "../../hooks/useKeepFocusWhenFull";
import {
  addTypedValues,
  splitTypedText,
  typedTextNotice,
  type ValueLimits,
} from "../../lib/typed-values";
import { FieldStatus, type FieldNotice, type FieldProblem } from "./FieldStatus";
import { LabeledGroup } from "./LabeledGroup";
import { ReadOnlyValues } from "./ReadOnlyValues";
import { ValueChips } from "./ValueChips";

interface ChipFieldProps {
  emptyText?: string;
  itemName: string;
  label: string;
  limits: Readonly<ValueLimits>;
  onChange: (values: string[]) => void;
  onTextChange: (text: string) => void;
  placeholder: string;
  problem: FieldProblem | null;
  readOnly?: boolean;
  text: string;
  values: readonly string[];
}

export function ChipField({
  emptyText,
  itemName,
  label,
  limits,
  onChange,
  onTextChange,
  placeholder,
  problem,
  readOnly = false,
  text,
  values,
}: Readonly<ChipFieldProps>) {
  const limitId = useId();
  const statusId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<FieldNotice | null>(null);
  const isFull = values.length >= limits.MAX_ITEMS;
  const isClosed = isFull && text === "";
  const groupRef = useKeepFocusWhenFull<HTMLDivElement>(isFull, isClosed);

  useFocusOnProblem(inputRef, problem);

  const explain = (reason: string | null) => {
    setNotice(reason === null ? null : { isShown: true, text: reason });
  };

  const add = (typed: string, following: string) => {
    const addition = addTypedValues(values, typed, limits);
    const kept = [addition.rest, following].filter(Boolean).join(", ");

    if (addition.added.length > 0) {
      onChange(addition.values);
      setNotice({ isShown: false, text: `Added ${addition.added.join(", ")}` });
    }

    if (addition.notice !== null) {
      explain(addition.notice);
    }

    if (kept !== text) {
      onTextChange(kept);
    }
  };

  const handleText = (typed: string) => {
    const { finished, rest } = splitTypedText(typed, limits);

    if (finished === "") {
      explain(typedTextNotice(typed, limits));
      onTextChange(rest);
    } else {
      add(finished, rest);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      add(text, "");
    }
  };

  const handleBlur = useAfterPress(() => {
    if (text !== "" && document.activeElement !== inputRef.current) {
      add(text, "");
    }
  });

  const handleRemove = (index: number) => {
    setNotice({ isShown: false, text: `Removed ${values[index] ?? ""}` });
    onChange(values.toSpliced(index, 1));
  };

  if (readOnly) {
    return <ReadOnlyValues emptyText={emptyText} label={label} values={values} />;
  }

  return (
    <LabeledGroup
      className="gap-3"
      describedBy={isFull ? limitId : undefined}
      label={label}
      ref={groupRef}
    >
      {values.length === 0 ? (
        emptyText === undefined ? null : (
          <Text className="text-fg-muted">{emptyText}</Text>
        )
      ) : (
        <ValueChips
          onLastRemoved={() => inputRef.current?.focus()}
          onRemove={handleRemove}
          values={values}
        />
      )}

      {isClosed ? null : (
        <div className="flex gap-2">
          <Input
            aria-describedby={problem === null ? undefined : statusId}
            aria-invalid={problem !== null}
            aria-label={`Add ${itemName}`}
            autoComplete="off"
            enterKeyHint="done"
            onBlur={handleBlur}
            onChange={(event) => handleText(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            ref={inputRef}
            size="roomy"
            type="text"
            value={text}
          />
          <Button
            className="h-auto"
            color="neutral"
            onClick={() => {
              add(text, "");
              inputRef.current?.focus();
            }}
            variant="outline"
          >
            Add
          </Button>
        </div>
      )}

      <FieldStatus
        id={statusId}
        isFull={isFull}
        limitId={limitId}
        maxItems={limits.MAX_ITEMS}
        notice={notice}
        problem={problem}
      />
    </LabeledGroup>
  );
}
