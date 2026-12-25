"use client";

import type { CompanyMatchDto } from "@huglead/shared/dtos";
import { linkedinCompanyUrl } from "@huglead/shared/utils";
import { Button, Text } from "@huglead/ui";
import { useRef, useState } from "react";
import { useCompanySearch } from "../../../hooks/useCompanySearch";
import { companyPageText } from "../../../lib/company-search";
import { companyPageQuery, missingLinkText, type Competitor } from "../../../lib/competitors";
import { PastedLinkField } from "./PastedLinkField";

interface CompetitorPageProps {
  canSearch: boolean;
  competitor: Competitor;
  onChoose: (company: Pick<CompanyMatchDto, "linkedinUrl" | "name">) => void;
  organizationId: string;
}

export function CompetitorPage({
  canSearch,
  competitor,
  onChoose,
  organizationId,
}: Readonly<CompetitorPageProps>) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState<"asked" | "declined" | "idle">("idle");
  const isOpen = step === "asked" && canSearch;
  const search = useCompanySearch({
    isActive: isOpen,
    organizationId,
    text: companyPageQuery(competitor),
  });
  const companies = isOpen && search.status === "found" ? search.companies : [];
  const line = isOpen ? companyPageText(search) : null;
  const isPasted =
    !canSearch || step === "declined" || (line !== null && search.status !== "searching");
  const { name } = competitor;

  const handleFind = () => {
    setStep("asked");
    rootRef.current?.focus({ preventScroll: true });
  };

  return (
    <div className="flex flex-col gap-2 outline-none" ref={rootRef} tabIndex={-1}>
      <Text className="flex flex-wrap items-center gap-x-2 gap-y-1 text-dense/4.5 text-fg-muted">
        <span>{missingLinkText.linkedin}</span>
        {canSearch && step === "idle" ? (
          <Button
            aria-label={`Find the LinkedIn page of ${name}`}
            onClick={handleFind}
            size="sm"
            variant="link"
          >
            Find it
          </Button>
        ) : null}
      </Text>
      <Text className="text-dense/4.5 text-fg-muted empty:sr-only" role="status">
        {line}
      </Text>
      {isPasted ? (
        <PastedLinkField
          autoFocus={step === "declined"}
          label={`LinkedIn page of ${name}`}
          onPasted={(linkedinUrl) => onChoose({ linkedinUrl, name })}
          placeholder="linkedin.com/company/acme"
          read={linkedinCompanyUrl}
          refusal="Use a company page, such as linkedin.com/company/acme."
        />
      ) : null}
      {companies.length === 0 ? null : (
        <>
          <ul aria-label={`Companies like ${name}`} className="flex flex-col gap-2">
            {companies.map((company) => (
              <li className="flex items-center gap-3" key={company.linkedinUrl}>
                <div className="min-w-0 flex-1">
                  <a
                    className="text-sm/5 font-medium wrap-anywhere text-accent hover:underline"
                    href={company.linkedinUrl}
                    rel="noreferrer"
                    target="_blank"
                  >
                    {company.name}
                  </a>
                  {company.description === null ? null : (
                    <Text className="truncate text-dense/4.5 text-fg-muted">
                      {company.description}
                    </Text>
                  )}
                </div>
                <Button
                  aria-label={`Choose ${company.name}`}
                  color="neutral"
                  onClick={() => onChoose(company)}
                  size="sm"
                  variant="outline"
                >
                  Choose
                </Button>
              </li>
            ))}
          </ul>
          <Button
            className="self-start"
            onClick={() => setStep("declined")}
            size="sm"
            variant="link"
          >
            None of these
          </Button>
        </>
      )}
    </div>
  );
}
