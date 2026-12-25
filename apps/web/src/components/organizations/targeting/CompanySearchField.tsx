"use client";

import { productLimits } from "@huglead/shared/constants";
import type { CompanyMatchDto } from "@huglead/shared/dtos";
import { Input, Text } from "@huglead/ui";
import { useId, useState, type KeyboardEvent, type Ref } from "react";
import { comboboxOptionId } from "../../../hooks/useCombobox";
import { useCompanySearch } from "../../../hooks/useCompanySearch";
import { companySearchText } from "../../../lib/company-search";
import { ComboboxMatch } from "../../combobox/ComboboxMatch";
import { ComboboxOption } from "../../combobox/ComboboxOption";

interface CompanySearchFieldProps {
  canSearch: boolean;
  describedBy?: string;
  inputLabel: string;
  isFull: boolean;
  isInvalid: boolean;
  onChoose: (company: CompanyMatchDto) => void;
  onTextChange: (text: string) => void;
  onTyped: () => void;
  organizationId: string;
  ref?: Ref<HTMLInputElement>;
  text: string;
}

const TYPED = "typed";

export function CompanySearchField({
  canSearch,
  describedBy,
  inputLabel,
  isFull,
  isInvalid,
  onChoose,
  onTextChange,
  onTyped,
  organizationId,
  ref,
  text,
}: Readonly<CompanySearchFieldProps>) {
  const listId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const typed = text.trim();
  const isShown = isOpen && !isFull && typed !== "";
  const search = useCompanySearch({ isActive: isShown && canSearch, organizationId, text });
  const companies = search.status === "found" ? search.companies : [];
  const keys = [...companies.map(({ linkedinUrl }) => linkedinUrl), TYPED];
  const position = highlighted === null ? -1 : keys.indexOf(highlighted);
  const line = companySearchText(search);
  const found = companies.length === 0 ? null : `${String(companies.length)} found on LinkedIn`;

  const close = () => {
    setIsOpen(false);
    setHighlighted(null);
  };

  const choose = (index: number) => {
    const company = companies[index];
    close();

    if (company === undefined) {
      onTyped();
    } else {
      onChoose(company);
    }
  };

  const highlight = (index: number) => {
    setHighlighted(keys[index] ?? null);
    document.getElementById(comboboxOptionId(listId, index))?.scrollIntoView({ block: "nearest" });
  };

  const handleArrow = (step: -1 | 1) => {
    if (!isShown) {
      setIsOpen(true);
    } else if (step === 1) {
      highlight(Math.min(position + 1, keys.length - 1));
    } else {
      highlight(position === -1 ? keys.length - 1 : position - 1);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) {
      return;
    }

    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        handleArrow(1);
        break;
      case "ArrowUp":
        event.preventDefault();
        handleArrow(-1);
        break;
      case "Enter":
        event.preventDefault();

        if (typed !== "") {
          choose(position);
        }

        break;
      case "Escape":
        if (isShown) {
          event.preventDefault();
          close();
        }

        break;
    }
  };

  const renderOption = (key: string, index: number) => {
    const company = companies[index];

    return (
      <ComboboxOption
        highlighted={index === position}
        id={comboboxOptionId(listId, index)}
        key={key}
        onHighlight={() => setHighlighted(key)}
        onSelect={() => choose(index)}
        selected={false}
      >
        {company === undefined ? (
          <span className="line-clamp-2 min-w-0 font-medium wrap-anywhere text-accent">
            Add &quot;{typed}&quot;
          </span>
        ) : (
          <span className="flex min-w-0 flex-col">
            <span className="wrap-anywhere">
              <ComboboxMatch query={typed} text={company.name} />
            </span>
            {company.description === null ? null : (
              <span className="truncate text-dense/4.5 text-fg-muted">{company.description}</span>
            )}
          </span>
        )}
      </ComboboxOption>
    );
  };

  return (
    <div className="relative">
      <Input
        aria-activedescendant={
          isShown && position !== -1 ? comboboxOptionId(listId, position) : undefined
        }
        aria-autocomplete="list"
        aria-controls={isShown ? listId : undefined}
        aria-describedby={describedBy}
        aria-expanded={isShown}
        aria-invalid={isInvalid}
        aria-label={inputLabel}
        autoComplete="off"
        enterKeyHint="done"
        maxLength={productLimits.website.MAX_LENGTH}
        onBlur={close}
        onChange={(event) => {
          setIsOpen(true);
          setHighlighted(null);
          onTextChange(event.target.value);
        }}
        onClick={() => setIsOpen(true)}
        onKeyDown={handleKeyDown}
        placeholder={inputLabel}
        ref={ref}
        role="combobox"
        size="roomy"
        spellCheck={false}
        type="text"
        value={text}
      />
      <Text className="sr-only" role="status">
        {isShown ? (line ?? found) : null}
      </Text>
      {isShown ? (
        <div
          className="absolute inset-x-0 top-full z-10 mt-2 rounded-menu bg-bg-popover p-1.5 shadow-popover motion-safe:animate-popover-in"
          onMouseDown={(event) => event.preventDefault()}
        >
          <div className="max-h-80 overflow-y-auto overscroll-contain">
            {line === null ? null : (
              <Text aria-hidden="true" as="div" className="px-2.5 py-2 text-fg-muted">
                {line}
              </Text>
            )}
            <ul aria-label="Companies" className="flex flex-col gap-px" id={listId} role="listbox">
              {keys.map(renderOption)}
            </ul>
          </div>
        </div>
      ) : null}
    </div>
  );
}
