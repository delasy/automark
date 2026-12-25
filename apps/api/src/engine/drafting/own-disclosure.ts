import type { Product } from "@huglead/db";
import { containsLink } from "@huglead/shared/utils";
import { competitorDomain } from "../fingerprint.js";
import { cleanUntrustedField } from "../untrusted-text.js";
import { namesProduct, wordsOf } from "./message-check.js";

type DisclosedProduct = Pick<Product, "name" | "url">;

const DOMAIN_ENDING = /\.\p{L}+$/u;
const VARIABLE_MARKS = /[{}[\]]/g;
const SPECIAL = /[.*+?^${}()|[\]\\]/g;
const PROTOCOL = String.raw`(?:https?:\/\/)?`;
const LINK = String.raw`${PROTOCOL}[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+\S*`;
const MADE_THING =
  "(?:side project|product|tool|app|startup|project|software|service|platform|extension|plugin|saas|company|site|website|business)";
const NEVER_BOUGHT = "(?:side project|product|startup|extension|plugin|saas)";
const MADE =
  "(?:built|made|created|founded|cofounded|co-founded|develop|developed|work at|work for)";
const MAKER = "(?:co-?)?(?:founder|maker|creator|developer|ceo)";
const NAMED = String.raw`(?:(?:(?:a|an|the|this|my|our)\s+)?${MADE_THING}\s+(?:(?:called|named)\s+)?)?`;
const ENDS_CLAUSE = String.raw`(?=\s*(?:$|[.,;:!?()–—]))`;
const GOES_ON = String.raw`(?=\s*(?:$|[.,;:!?()–—])|\s+(?:after|and|as|because|but|for|since|so|that|to|when|which|with)\s)`;
const STARTS_SENTENCE = String.raw`(?:^|[.!?\n])\s*`;
const BEFORE_A_NAME = String.raw`(?:(?:^|[.!?,:;\n])\s*|\b(?:called|named|recommend|try|use|used|using)\s+)`;

function escaped(text: string): string {
  return text.replace(SPECIAL, String.raw`\$&`);
}

function namePattern(name: string): string {
  return name
    .split(/\s+/)
    .map(escaped)
    .join(String.raw`\s+`);
}

function wholePattern(thing: string): string {
  return String.raw`(?<![\p{L}\p{N}])${thing}(?![\p{L}\p{N}])`;
}

function matches(text: string, pattern: string): boolean {
  return new RegExp(pattern, "iu").test(text);
}

function saysItIsTheirs(text: string, thing: string): boolean {
  const it = wholePattern(thing);

  return [
    String.raw`\b(?:i|we)(?:['’]ve|\s+have)?\s+${MADE}\s+${NAMED}${it}${GOES_ON}`,
    String.raw`\b(?:i\s+am|i['’]m|we\s+are|we['’]re)\s+(?:building|developing)\s+${NAMED}${it}${GOES_ON}`,
    String.raw`\b(?:i\s+am|i['’]m)\s+(?:(?:a|the)\s+)?${MAKER}\s+(?:of|at|behind)\s+${it}${GOES_ON}`,
    String.raw`${STARTS_SENTENCE}(?:my|our)\s+(?:own\s+)?${NEVER_BOUGHT}\s+(?:(?:called|named)\s+)?${it}`,
    String.raw`${it}\s+is\s+(?:my|our)\s+(?:own\s+)?(?:${NEVER_BOUGHT}|company|business)${ENDS_CLAUSE}`,
  ].some((phrase) => matches(text, phrase));
}

function isNamedIn(text: string, name: string): boolean {
  return (
    namesProduct(wordsOf(text), wordsOf(name)) ||
    matches(text, `${BEFORE_A_NAME}${wholePattern(namePattern(name))}`)
  );
}

function isTheirLink(text: string): boolean {
  const links = Array.from(text.matchAll(new RegExp(LINK, "giu")));
  return links.length === 1 && saysItIsTheirs(text, LINK);
}

function linkPattern(url: string | null): string | null {
  const host = competitorDomain(url);
  return host === null ? null : String.raw`${PROTOCOL}(?:www\.)?${escaped(host)}(?:\/\S*)?`;
}

export function disclosureFor(template: string, { name, url }: DisclosedProduct): string | null {
  const names = [name, name.replace(DOMAIN_ENDING, "")].filter((part) => wordsOf(part).length > 0);
  const link = linkPattern(url);
  const isMeant =
    names.some((part) => isNamedIn(template, part)) ||
    (link !== null && matches(template, wholePattern(link)));

  if (!isMeant && !template.split(/\s+/).some(containsLink)) {
    return null;
  }

  const own = [...names.map(namePattern), ...(link === null ? [] : [link])];

  if (own.some((thing) => saysItIsTheirs(template, thing)) || (!isMeant && isTheirLink(template))) {
    return null;
  }

  const shownName = cleanUntrustedField(name.replace(VARIABLE_MARKS, " "));
  return `Disclosure: ${shownName ?? "this"} is my product.`;
}
