"use client";

import { TrashIcon } from "@heroicons/react/24/outline";
import { ActionHint, ButtonIcon, Field, Input, LabeledField } from "@huglead/ui";
import { useRef, type KeyboardEvent, type ReactNode, type Ref } from "react";

interface TextListLimits {
  ITEM_MAX_LENGTH: number;
  MAX_ITEMS: number;
}

interface TextListFieldProps {
  error?: string;
  id: string;
  itemName: string;
  items: string[];
  label: ReactNode;
  limits: Readonly<TextListLimits>;
  onChange: (items: string[]) => void;
  placeholder: string;
  ref?: Ref<HTMLInputElement>;
}

export function TextListField({
  error,
  id,
  itemName,
  items,
  label,
  limits,
  onChange,
  placeholder,
  ref,
}: Readonly<TextListFieldProps>) {
  const listRef = useRef<HTMLUListElement>(null);
  const errorId = `${id}-error`;
  const rows = items.length < limits.MAX_ITEMS ? [...items, ""] : items;

  const handleChange = (index: number, text: string) => {
    if (index === items.length) {
      onChange([...items, text]);
    } else if (index === items.length - 1 && text === "") {
      onChange(items.slice(0, -1));
    } else {
      onChange(items.with(index, text));
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>, index: number) => {
    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      listRef.current?.querySelectorAll("input")[index + 1]?.focus();
    }
  };

  const handleRemove = (index: number) => {
    if (index === items.length - 1) {
      const removeButtons = listRef.current?.querySelectorAll("button");
      const target = removeButtons?.[index - 1] ?? listRef.current?.querySelector("input");
      target?.focus();
    }

    onChange(items.toSpliced(index, 1));
  };

  return (
    <LabeledField error={error} errorId={errorId} htmlFor={id} label={label}>
      <ul className="flex flex-col gap-2" ref={listRef}>
        {rows.map((item, index) => {
          const isDraft = index === items.length;
          const position = index + 1;

          return (
            <li className="flex items-center gap-1.5" key={index}>
              <Field className="min-w-0 flex-1" invalid={error !== undefined && isDraft}>
                <Input
                  aria-describedby={error === undefined ? undefined : errorId}
                  aria-label={isDraft ? `Add ${itemName}` : `Edit ${itemName} ${position}`}
                  id={index === 0 ? id : `${id}-${position}`}
                  maxLength={limits.ITEM_MAX_LENGTH}
                  onChange={(event) => handleChange(index, event.target.value)}
                  onKeyDown={(event) => handleKeyDown(event, index)}
                  placeholder={isDraft ? placeholder : undefined}
                  ref={index === rows.length - 1 ? ref : undefined}
                  size="roomy"
                  value={item}
                />
              </Field>
              {isDraft ? (
                <span className="size-9 shrink-0" />
              ) : (
                <ActionHint className="shrink-0" hint="Remove">
                  <ButtonIcon
                    aria-label={`Remove ${itemName} ${position}`}
                    onClick={() => handleRemove(index)}
                    size="md"
                    variant="danger-hover"
                  >
                    <TrashIcon />
                  </ButtonIcon>
                </ActionHint>
              )}
            </li>
          );
        })}
      </ul>
    </LabeledField>
  );
}
