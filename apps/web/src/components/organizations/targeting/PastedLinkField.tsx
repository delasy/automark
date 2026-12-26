"use client";

import { productLimits } from "@huglead/shared/constants";
import { Button, Input, Text } from "@huglead/ui";
import { useId, useState, type KeyboardEvent } from "react";

interface PastedLinkFieldProps {
  autoFocus: boolean;
  label: string;
  onPasted: (link: string) => void;
  placeholder: string;
  read: (text: string) => string | null;
  refusal: string;
}

export function PastedLinkField({
  autoFocus,
  label,
  onPasted,
  placeholder,
  read,
  refusal,
}: Readonly<PastedLinkFieldProps>) {
  const problemId = useId();
  const [text, setText] = useState("");
  const [isRefused, setIsRefused] = useState(false);

  const add = () => {
    const link = read(text);

    if (link === null) {
      setIsRefused(true);
    } else {
      onPasted(link);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      add();
    }
  };

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <Input
            aria-describedby={isRefused ? problemId : undefined}
            aria-invalid={isRefused}
            aria-label={label}
            autoCapitalize="none"
            autoComplete="off"
            autoFocus={autoFocus}
            enterKeyHint="done"
            maxLength={productLimits.website.MAX_LENGTH}
            onChange={(event) => {
              setIsRefused(false);
              setText(event.target.value);
            }}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            spellCheck={false}
            type="text"
            value={text}
          />
        </div>
        <Button aria-label={`Add the ${label}`} color="neutral" onClick={add} variant="outline">
          Add
        </Button>
      </div>
      <Text className="text-dense/4.5 text-danger empty:sr-only" id={problemId} role="status">
        {isRefused ? refusal : null}
      </Text>
    </div>
  );
}
