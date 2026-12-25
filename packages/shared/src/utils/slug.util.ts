import { isReservedOrganizationSlug, organization } from "../constants/organization.constant.js";

const { MAX_LENGTH, MIN_LENGTH } = organization.slug;
const RANDOM_LENGTH = 8;

export function slugFromName(name: string): string {
  const slug = name
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-/, "")
    .slice(0, MAX_LENGTH)
    .replace(/-$/, "");

  return slug.length < MIN_LENGTH || isReservedOrganizationSlug(slug)
    ? `org-${crypto.randomUUID().slice(0, RANDOM_LENGTH)}`
    : slug;
}
