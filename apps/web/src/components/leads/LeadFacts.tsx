import type { LeadDetailsDto } from "@huglead/shared/dtos";
import { Link } from "@huglead/ui";
import type { ReactNode } from "react";
import { LeadPanelSection } from "./LeadPanelSection";
import { MaybeUnknown } from "./MaybeUnknown";

interface LeadFactsProps {
  lead: LeadDetailsDto;
}

interface FactProps {
  children: ReactNode;
  label: string;
}

interface FactLinkProps {
  href: string;
  value: string;
}

function Fact({ children, label }: Readonly<FactProps>) {
  return (
    <div className="flex items-baseline justify-between gap-6">
      <dt className="shrink-0 text-fg-muted">{label}</dt>
      <dd className="min-w-0 text-right wrap-anywhere text-fg">{children}</dd>
    </div>
  );
}

function FactLink({ href, value }: Readonly<FactLinkProps>) {
  return (
    <Link href={href} rel="noopener noreferrer" target="_blank">
      {value}
    </Link>
  );
}

export function LeadFacts({ lead }: Readonly<LeadFactsProps>) {
  const { companyIndustry, companyLocation, companySize, companyWebsite, location, profileUrl } =
    lead;

  return (
    <LeadPanelSection title="About">
      <dl className="flex flex-col gap-2.5 text-sm/5">
        <Fact label="Profile">
          {profileUrl === null ? (
            <MaybeUnknown value={null} />
          ) : (
            <FactLink href={profileUrl} value={profileUrl.replace(/^https?:\/\//u, "")} />
          )}
        </Fact>
        <Fact label="Location">
          <MaybeUnknown value={location} />
        </Fact>
        <Fact label="Company">
          <MaybeUnknown value={lead.company} />
        </Fact>
        <Fact label="Industry">
          <MaybeUnknown value={companyIndustry} />
        </Fact>
        <Fact label="Company size">
          <MaybeUnknown value={companySize} />
        </Fact>
        <Fact label="Company location">
          <MaybeUnknown value={companyLocation} />
        </Fact>
        <Fact label="Website">
          {companyWebsite === null ? (
            <MaybeUnknown value={null} />
          ) : (
            <FactLink href={`https://${companyWebsite}`} value={companyWebsite} />
          )}
        </Fact>
      </dl>
    </LeadPanelSection>
  );
}
