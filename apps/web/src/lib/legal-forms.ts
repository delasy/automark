const LEGAL_FORMS: ReadonlySet<string> = new Set([
  "a/s",
  "ab",
  "ag",
  "bv",
  "co",
  "coltd",
  "corp",
  "corporation",
  "gmbh",
  "gmbh&cokg",
  "inc",
  "incorporated",
  "limited",
  "llc",
  "llp",
  "ltd",
  "nv",
  "oy",
  "oyj",
  "plc",
  "pteltd",
  "ptyltd",
  "sa",
  "sarl",
  "sas",
  "srl",
]);
const LONGEST_FORM_WORDS = 4;

function withoutDots(part: string): string {
  return part.replace(/[\s.]/g, "").toLowerCase();
}

export function isLegalForm(part: string): boolean {
  return LEGAL_FORMS.has(withoutDots(part));
}

export function mayBecomeLegalForm(part: string): boolean {
  const typed = withoutDots(part);
  return [...LEGAL_FORMS].some((form) => form.startsWith(typed));
}

export function companyNameKey(name: string): string {
  const words = name
    .normalize("NFKC")
    .toLowerCase()
    .split(/[\s,]+/)
    .filter(Boolean);
  const formStart = words.findIndex(
    (_word, index) =>
      index > 0 &&
      index >= words.length - LONGEST_FORM_WORDS &&
      isLegalForm(words.slice(index).join("")),
  );

  return (formStart === -1 ? words : words.slice(0, formStart)).join(" ");
}
