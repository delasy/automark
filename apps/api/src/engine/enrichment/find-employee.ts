import { type LeadWithContext, LeadStatus, repositories } from "@huglead/db";
import { textTerms } from "../fingerprint.js";
import { removedProfilesOf } from "../person.js";
import { usageRecorder } from "../usage.js";
import { type EmployeeResult, searchEmployees } from "./people.js";

interface ReachableEmployee extends EmployeeResult {
  profileUrl: string;
}

const LINKEDIN_PROFILE = "https://linkedin.com/in/";
const MIN_WORD_LENGTH = 4;

function longWords(text: string): Set<string> {
  return new Set(textTerms(text).filter((term) => term.length >= MIN_WORD_LENGTH));
}

export function bestEmployee<T extends Pick<EmployeeResult, "details" | "isFounder">>(
  employees: readonly T[],
  icp: string,
): T | undefined {
  const icpWords = longWords(icp);
  const ranked = employees.map((employee) => {
    const titleWords = [...longWords(employee.details.role ?? "")];
    return { employee, shared: titleWords.filter((word) => icpWords.has(word)).length };
  });
  const [best] = ranked.toSorted(
    (a, b) => b.shared - a.shared || Number(b.employee.isFounder) - Number(a.employee.isFounder),
  );

  return best?.employee;
}

async function listReachable(employees: readonly EmployeeResult[]): Promise<ReachableEmployee[]> {
  const removed = await removedProfilesOf(employees.flatMap(({ profileUrls }) => profileUrls));

  return employees.flatMap((employee) => {
    const { profileUrls } = employee;
    const profileUrl =
      profileUrls.find((url) => url.startsWith(LINKEDIN_PROFILE)) ?? profileUrls[0];

    return profileUrl === undefined || profileUrls.some((url) => removed.has(url))
      ? []
      : [{ ...employee, profileUrl }];
  });
}

export async function findEmployee(
  { id, productId }: LeadWithContext,
  companyDomain: string,
): Promise<string | null> {
  const employees = await listReachable(
    await searchEmployees(companyDomain, usageRecorder({ productId })),
  );
  const product = await repositories.product.findById(productId);
  const best = product === null ? undefined : bestEmployee(employees, product.icp);

  if (best === undefined) {
    return null;
  }

  const person = await repositories.person.createIfMissing(best.profileUrl, {
    ...best.details,
    enrichedAt: null,
  });
  await repositories.lead.updateIfStatus(id, [LeadStatus.new], { personId: person.id });

  return best.profileUrl;
}
