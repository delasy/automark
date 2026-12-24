import { cleanUntrustedText } from "@huglead/shared/utils";

export { cleanUntrustedText };
export const FIELD_MAX_LENGTH = 300;

export function cleanUntrustedField(value: string | null | undefined): string | null {
  return cleanUntrustedText(value ?? "", FIELD_MAX_LENGTH) || null;
}
