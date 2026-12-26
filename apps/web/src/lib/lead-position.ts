import type { LeadHeadDto } from "@huglead/shared/dtos";
import { companyNameKey } from "./legal-forms";

type PositionedLead = Pick<LeadHeadDto, "company" | "name" | "role">;

const WORDS = /[\p{L}\p{M}\p{N}]+/gu;

function spacedWords(text: string): string {
  return ` ${(text.toLowerCase().match(WORDS) ?? []).join(" ")} `;
}

function namesCompany(role: string, company: string): boolean {
  return spacedWords(role).includes(spacedWords(companyNameKey(company)));
}

export function isCompanyLead({ company, name }: PositionedLead): boolean {
  return company === name;
}

export function leadPosition(lead: PositionedLead): string | null {
  const { company, role } = lead;

  if (isCompanyLead(lead)) {
    return role ?? "Company";
  }

  if (role === null || company === null) {
    return role ?? company;
  }

  return namesCompany(role, company) ? role : `${role}\u00a0\u00b7 ${company}`;
}

export function noRecipientNote({ company }: Pick<LeadHeadDto, "company">): string {
  const next =
    company === null
      ? "Open the signal below to see who is behind it."
      : `Look for the right person at ${company}.`;

  return `Huglead doesn't know where to send this. ${next}`;
}
