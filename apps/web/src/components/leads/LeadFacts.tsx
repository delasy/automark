import type { LeadDetailsDto } from "@huglead/shared/dtos";
import { Link } from "@huglead/ui";
import { isCompanyLead } from "../../lib/lead-position";
import { LeadPanelSection } from "./LeadPanelSection";

interface LeadFactsProps {
  lead: LeadDetailsDto;
}

interface Fact {
  href?: string;
  label: string;
  value: string | null;
}

function factsOf(lead: LeadDetailsDto): Fact[] {
  const { companyWebsite, profileUrl } = lead;

  return [
    {
      href: profileUrl ?? undefined,
      label: "Profile",
      value: profileUrl?.replace(/^https?:\/\//u, "") ?? null,
    },
    { label: "Location", value: lead.location },
    { label: "Company", value: isCompanyLead(lead) ? null : lead.company },
    { label: "Industry", value: lead.companyIndustry },
    { label: "Company size", value: lead.companySize },
    { label: "Company location", value: lead.companyLocation },
    { href: `https://${companyWebsite ?? ""}`, label: "Website", value: companyWebsite },
  ].filter(({ value }) => value !== null);
}

export function LeadFacts({ lead }: Readonly<LeadFactsProps>) {
  const facts = factsOf(lead);

  if (facts.length === 0) {
    return null;
  }

  return (
    <LeadPanelSection title="About">
      <dl className="flex flex-col gap-2.5 text-sm/5">
        {facts.map(({ href, label, value }) => (
          <div className="flex items-baseline justify-between gap-6" key={label}>
            <dt className="shrink-0 text-fg-muted">{label}</dt>
            <dd className="min-w-0 text-right wrap-anywhere text-fg">
              {href === undefined ? (
                value
              ) : (
                <Link href={href} rel="noopener noreferrer" target="_blank">
                  {value}
                </Link>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </LeadPanelSection>
  );
}
