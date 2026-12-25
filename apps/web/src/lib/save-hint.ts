import type { ProductDto } from "@huglead/shared/dtos";

interface ProductChanges {
  description?: string;
  painPoints?: readonly string[];
}

export function saveHint(
  { description = "", painPoints }: ProductChanges,
  { status }: Pick<ProductDto, "status">,
): string | null {
  const isDescribed = description.trim() !== "";

  if (status === "needs_description") {
    return isDescribed ? "Huglead starts looking for leads once this is saved." : null;
  }

  if (status !== "ready") {
    return null;
  }

  if (isDescribed) {
    return "Huglead uses the new text for scoring and plans the searches again within about 10 minutes.";
  }

  return painPoints === undefined
    ? null
    : "Huglead plans the searches again within about 10 minutes.";
}
