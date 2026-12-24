const INVISIBLE_CHARACTERS = /(?![\n\t])[\p{Cc}\p{Cf}\p{Cs}\p{Variation_Selector}]/gu;

export function cleanUntrustedText(text: string, maxLength: number): string {
  const cleaned = text.replace(INVISIBLE_CHARACTERS, "").normalize("NFC").trim();
  const cut = cleaned.slice(0, maxLength);

  return cut.isWellFormed() ? cut : cut.slice(0, -1);
}
