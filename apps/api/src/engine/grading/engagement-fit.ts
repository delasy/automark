import * as z from "zod";
import { engineConstants } from "../constants.js";

const { engagementFit } = engineConstants;

const FactSchema = z.enum(["match", "mismatch", "unknown"]);

export const PersonVerdictSchema = z.object({
  role: z.enum(["match", "near", "other", "unknown"]),
  seniority: FactSchema,
  companyKind: FactSchema,
  companySize: FactSchema,
  place: FactSchema,
  ruledOut: z.enum(["no", "competitor", "seller", "excluded", "turned_down"]),
});

export type PersonVerdict = z.infer<typeof PersonVerdictSchema>;

export const PERSON_VERDICT_MESSAGE = `The customer is whom icp describes. Where product.targets is present, it decides instead of icp: titles for role and seniority, industries and company_types for companyKind, company_sizes for companySize, locations for place. One match in a list is enough. A list that is not there means no choice; then go by icp.

Pick the first five by these definitions:

role, their work compared with the customer's:
- match: they do the work this product is for. A similar title for the same work matches: for "Head of Sales", a sales director or the owner of a small company who sells. So does the work of someone in accepted.
- near: a neighbouring job. The same field or department, but the headline does not say that the work this product is for is theirs.
- other: any other work, study or trade that the customer does not have.
- unknown: no work is stated, only a motto, an interest, a name, a place or nothing.
For payroll software, a payroll manager, a bookkeeper with clients and the owner of a small firm match, a recruiter is near and a designer is other. When someone states several jobs, take the one closest to the customer.
Owners, founders and freelancers, which includes anyone who offers their own work to clients, are decided by their business instead: match when icp names owners, founders, freelancers, solopreneurs or small businesses of any kind, or when their business is of a kind icp names; other when it is stated to be of another kind; unknown when icp wants certain kinds and theirs is not stated.
When product.targets has titles, only those decide role, before icp and accepted: match needs the work of one of the titles, whoever they work for. An owner, founder or freelancer then matches when a title names that, or when they do the work of a title themselves; if not, they are near or other like anybody else.

seniority, whether they could choose or use such a product at work:
- match: an owner, freelancer or manager, or a specialist who does this work.
- mismatch: a student, intern, trainee or learner, an assistant to the one who does the work, or someone looking for a job. When icp or a title names such people as the customer, they are a match instead.
- unknown: not stated.

companyKind, the kind of company or its industry; someone who works for themselves is a business of one:
- match: a kind the customer has.
- mismatch: a kind the customer clearly does not have.
- unknown: not stated, or the customer can have any kind.

companySize:
- match: a size the customer has. Working for themselves is a company of one.
- mismatch: clearly larger or smaller.
- unknown: not stated, or the customer can have any size.

place, where they are:
- match: a place the customer is in. A region includes every country in it.
- mismatch: a stated place outside it.
- unknown: not stated, or the customer can be anywhere. Words like global or remote are no place.

Unknown is a full answer: it counts neither for nor against anybody. Never guess a fact from a name, a language or the post, and never add what you know about a company from elsewhere: its facts are looked up later. A company's name tells its kind only when the name itself says it, as in "college".

ruledOut, the first that applies:
- competitor: works for the product's own company or one of its competitors, or sells a product that competes with it, even when icp describes them. Doing the work this product is for, as an agency or a freelancer does for clients, is no competition.
- seller: their own words offer a product or a service to the account they wrote to.
- excluded: exclusions names them, their work or their company.
- turned_down: a note in rejected clearly applies to them as well.
- no: none of these.`;

export function fitOf({ role, ruledOut, ...facts }: PersonVerdict): number {
  if (ruledOut !== "no") {
    return engagementFit.ruledOut;
  }

  const known = Object.values(facts);

  if (role !== "other" && known.includes("mismatch")) {
    return engagementFit.mismatch;
  }

  const matches = role === "match" ? known.filter((fact) => fact === "match").length : 0;
  return engagementFit.role[role] + matches * engagementFit.perMatch;
}
