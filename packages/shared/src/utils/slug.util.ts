import { isReservedTeamSlug, team } from "../constants/team.constant.js";

const { MAX_LENGTH, MIN_LENGTH } = team.slug;
const SUFFIX_LENGTH = 8;

function cutSlug(slug: string, maxLength: number): string {
  return slug.slice(0, maxLength).replace(/-$/, "");
}

export function slugWithSuffix(slug: string): string {
  const suffix = crypto.randomUUID().slice(0, SUFFIX_LENGTH);
  return `${cutSlug(slug, MAX_LENGTH - SUFFIX_LENGTH - 1)}-${suffix}`;
}

export function slugFromName(name: string): string {
  const words = name
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-/, "");
  const slug = cutSlug(words, MAX_LENGTH);

  return slug.length < MIN_LENGTH || isReservedTeamSlug(slug) ? slugWithSuffix("project") : slug;
}
