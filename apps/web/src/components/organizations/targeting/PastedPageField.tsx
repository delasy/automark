"use client";

import { productLimits } from "@huglead/shared/constants";
import { linkedinCompanyUrl } from "@huglead/shared/utils";
import { Button, Input, Text } from "@huglead/ui";
import { useId, useState, type KeyboardEvent } from "react";

interface PastedPageFieldProps {
  autoFocus: boolean;
  name: string;
  onPasted: (linkedinUrl: string) => void;
}

export function PastedPageField({ autoFocus, name, onPasted }: Readonly<PastedPageFieldProps>) {
  const problemId = useId();
  const [text, setText] = useState("");
  const [isRefused, setIsRefused] = useState(false);

  const add = () => {
    const linkedinUrl = linkedinCompanyUrl(text);

    if (linkedinUrl === null) {
      setIsRefused(true);
    } else {
      onPasted(linkedinUrl);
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
            aria-label={`LinkedIn page of ${name}`}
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
            placeholder="linkedin.com/company/acme"
            spellCheck={false}
            type="text"
            value={text}
          />
        </div>
        <Button
          aria-label={`Add the LinkedIn page of ${name}`}
          color="neutral"
          onClick={add}
          variant="outline"
        >
          Add
        </Button>
      </div>
      <Text className="text-dense/4.5 text-danger empty:sr-only" id={problemId} role="status">
        {isRefused ? "Use a company page, such as linkedin.com/company/acme." : null}
      </Text>
    </div>
  );
}
