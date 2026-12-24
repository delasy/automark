const INVISIBLE_CHARACTERS = /(?![\n\t])[\p{Cc}\p{Cf}\p{Cs}\p{Variation_Selector}]/gu;
export const FIELD_MAX_LENGTH = 300;

export function cleanUntrustedText(text: string, maxLength: number): string {
  const cleaned = text.replace(INVISIBLE_CHARACTERS, "").normalize("NFC").trim();
  const cut = cleaned.slice(0, maxLength);

  return cut.isWellFormed() ? cut : cut.slice(0, -1);
}

export function cleanUntrustedField(value: string | null | undefined): string | null {
  return cleanUntrustedText(value ?? "", FIELD_MAX_LENGTH) || null;
}
