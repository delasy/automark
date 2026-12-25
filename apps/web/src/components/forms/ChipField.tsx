"use client";

import { Button, cn, Input, Text } from "@huglead/ui";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { useAfterPress } from "../../hooks/useAfterPress";
import { useKeepFocus } from "../../hooks/useKeepFocus";
import { splitTypedText, withTypedValues, type ValueLimits } from "../../lib/typed-values";
import { LabeledGroup } from "./LabeledGroup";
import { ValueChips } from "./ValueChips";

interface ChipFieldNotice {
  isShown: boolean;
  text: string;
}

interface ChipFieldProps {
  emptyText?: string;
  itemName: string;
  label: string;
  limits: Readonly<ValueLimits>;
  onChange: (values: string[]) => void;
  onTextChange: (text: string) => void;
  placeholder: string;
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
  text,
  values,
}: Readonly<ChipFieldProps>) {
  const fullNoteId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<ChipFieldNotice | null>(null);
  const { keepFocus, ref: groupRef } = useKeepFocus<HTMLDivElement>();
  const isFull = values.length >= limits.MAX_ITEMS;
  const wasFull = useRef(isFull);

  useEffect(() => {
    if (isFull && !wasFull.current) {
      keepFocus();
    }

    wasFull.current = isFull;
  });

  const add = (typed: string, rest: string) => {
    const next = withTypedValues(values, typed, limits);
    const added = next.slice(values.length);

    if (added.length > 0) {
      onChange(next);
      setNotice({ isShown: false, text: `Added ${added.join(", ")}` });
    } else if (typed.trim() !== "") {
      setNotice({ isShown: true, text: `You already have "${typed.trim()}".` });
    }

    onTextChange(rest);
  };

  const handleText = (typed: string) => {
    const { finished, rest } = splitTypedText(typed, limits);

    if (finished === "") {
      setNotice(null);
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

  return (
    <LabeledGroup
      className="gap-3"
      describedBy={isFull ? fullNoteId : undefined}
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

      {isFull ? (
        <Text className="text-dense/4.5 text-fg-muted" id={fullNoteId}>
          {limits.MAX_ITEMS} is the most you can add. Remove one to add another.
        </Text>
      ) : (
        <div className="flex gap-2">
          <Input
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

      <Text
        className={cn(
          notice?.isShown === true ? "-mt-1 text-dense/4.5 wrap-anywhere text-fg-muted" : "sr-only",
        )}
        role="status"
      >
        {notice?.text}
      </Text>
    </LabeledGroup>
  );
}
