import {
  linkTlds,
  MAX_DOMAIN_LABELS,
  MAX_LINK_SCAN_LENGTH,
} from "../constants/link-detection.constant.js";

const ANGLE_BRACKETS_REGEX = /[<>]/;
const DOT_VARIANTS_REGEX = /[。．｡]/g;

const EXPLICIT_SCHEME_REGEX = /\b(?:https?|ftps?|mailto|tel|data|javascript):/i;
const GENERIC_SCHEME_REGEX = /\b[a-z][a-z0-9+.-]*:\/\//i;
const WWW_PREFIX_REGEX = /\bwww\./i;
const PROTOCOL_RELATIVE_REGEX = /(?:^|\s)\/\//;
const PUNYCODE_LABEL_REGEX = /\bxn--/i;

const DOMAIN_LABEL_PATTERN = "[a-z0-9](?:[a-z0-9-]*[a-z0-9])?";

const BARE_DOMAIN_REGEX = new RegExp(
  `\\b(?:${DOMAIN_LABEL_PATTERN}\\.){1,${MAX_DOMAIN_LABELS}}(?:${linkTlds.join("|")})\\b`,
  "i",
);

const LINK_REGEXES: readonly RegExp[] = [
  EXPLICIT_SCHEME_REGEX,
  GENERIC_SCHEME_REGEX,
  WWW_PREFIX_REGEX,
  PROTOCOL_RELATIVE_REGEX,
  BARE_DOMAIN_REGEX,
  PUNYCODE_LABEL_REGEX,
];

export function containsAngleBrackets(value: string): boolean {
  return ANGLE_BRACKETS_REGEX.test(value);
}

export function containsLink(value: string): boolean {
  if (value.length > MAX_LINK_SCAN_LENGTH) {
    return true;
  }

  const normalized = value.normalize("NFKC").replace(DOT_VARIANTS_REGEX, ".");
  return LINK_REGEXES.some((regex) => regex.test(normalized));
}
