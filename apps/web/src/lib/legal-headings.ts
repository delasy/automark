export interface LegalHeading {
  id: string;
  line: number;
  text: string;
}

const HEADING_PREFIX = "## ";
const LEADING_NUMBER_REGEX = /^\d+\.\s+/u;
const NON_WORD_REGEX = /[^\p{L}\p{N}]+/gu;
const EDGE_HYPHENS_REGEX = /^-|-$/gu;
const FALLBACK_SLUG = "section";

function headingSlug(text: string): string {
  const slug = text
    .replace(LEADING_NUMBER_REGEX, "")
    .toLowerCase()
    .replace(NON_WORD_REGEX, "-")
    .replace(EDGE_HYPHENS_REGEX, "");

  return slug === "" ? FALLBACK_SLUG : slug;
}

function unusedId(slug: string, used: ReadonlySet<string>): string {
  let id = slug;

  for (let suffix = 2; used.has(id); suffix += 1) {
    id = `${slug}-${suffix}`;
  }

  return id;
}

export function legalHeadings(content: string): LegalHeading[] {
  const used = new Set<string>();

  return content.split("\n").flatMap((source, index) => {
    if (!source.startsWith(HEADING_PREFIX)) {
      return [];
    }

    const text = source.slice(HEADING_PREFIX.length).trim();
    const id = unusedId(headingSlug(text), used);
    used.add(id);

    return [{ id, line: index + 1, text }];
  });
}
