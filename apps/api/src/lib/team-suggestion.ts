import { team } from "@automark/shared/constants";
import { isPossibleTeamSlug, slugifyTeamName, teamNameSchema } from "@automark/shared/validators";

const MAX_SLUG_VARIANT = 99;

const COUNTRY_SECOND_LEVEL_LABELS: ReadonlySet<string> = new Set([
  "ac",
  "co",
  "com",
  "edu",
  "gen",
  "go",
  "gov",
  "ltd",
  "ne",
  "net",
  "or",
  "org",
  "plc",
]);

const FREE_MAIL_FAMILIES: ReadonlySet<string> = new Set([
  "aol",
  "gmx",
  "hotmail",
  "live",
  "outlook",
  "yahoo",
  "yandex",
]);

const FREE_MAIL_DOMAINS: ReadonlySet<string> = new Set([
  "126.com",
  "139.com",
  "163.com",
  "aim.com",
  "att.net",
  "bellsouth.net",
  "bigpond.com",
  "bk.ru",
  "btinternet.com",
  "charter.net",
  "comcast.net",
  "cox.net",
  "daum.net",
  "duck.com",
  "earthlink.net",
  "fastmail.com",
  "fastmail.fm",
  "free.fr",
  "gmail.com",
  "googlemail.com",
  "hanmail.net",
  "hey.com",
  "icloud.com",
  "inbox.ru",
  "interia.pl",
  "laposte.net",
  "libero.it",
  "list.ru",
  "mac.com",
  "mail.com",
  "mail.ru",
  "mailbox.org",
  "me.com",
  "msn.com",
  "naver.com",
  "ntlworld.com",
  "o2.pl",
  "onet.pl",
  "optusnet.com.au",
  "orange.fr",
  "pm.me",
  "posteo.de",
  "proton.me",
  "protonmail.ch",
  "protonmail.com",
  "qq.com",
  "rambler.ru",
  "rediffmail.com",
  "rocketmail.com",
  "rogers.com",
  "sbcglobal.net",
  "seznam.cz",
  "sfr.fr",
  "shaw.ca",
  "sina.com",
  "sky.com",
  "sohu.com",
  "sympatico.ca",
  "t-online.de",
  "talktalk.net",
  "tiscali.it",
  "tuta.io",
  "tutanota.com",
  "ukr.net",
  "verizon.net",
  "virginmedia.com",
  "virgilio.it",
  "wanadoo.fr",
  "web.de",
  "wp.pl",
  "ymail.com",
  "zoho.com",
  "zohomail.com",
]);

function registrableLabels(domain: string): string[] {
  const labels = domain.split(".").filter((label) => label.length > 0);
  const last = labels.at(-1);
  const secondLast = labels.at(-2);

  if (
    labels.length >= 3 &&
    last?.length === 2 &&
    secondLast !== undefined &&
    COUNTRY_SECOND_LEVEL_LABELS.has(secondLast)
  ) {
    return labels.slice(-3);
  }

  return labels.slice(-2);
}

function titleCase(label: string): string {
  return label
    .split("-")
    .filter((word) => word.length > 0)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function suggestTeamName(email: string): string | null {
  const domain = email
    .slice(email.lastIndexOf("@") + 1)
    .trim()
    .toLowerCase();
  const registrable = registrableLabels(domain);
  const first = registrable[0];

  if (
    registrable.length < 2 ||
    first === undefined ||
    first.startsWith("xn--") ||
    FREE_MAIL_FAMILIES.has(first) ||
    FREE_MAIL_DOMAINS.has(registrable.join("."))
  ) {
    return null;
  }

  const parsed = teamNameSchema.safeParse(titleCase(first));
  return parsed.success ? parsed.data : null;
}

function withSuffix(base: string, variant: number): string {
  const suffix = `-${variant}`;
  return `${base.slice(0, team.slug.MAX_LENGTH - suffix.length).replace(/-+$/, "")}${suffix}`;
}

export function teamSlugCandidates(name: string): string[] {
  const base = slugifyTeamName(name);

  if (base.length === 0) {
    return [];
  }

  const variants = Array.from({ length: MAX_SLUG_VARIANT - 1 }, (_, index) =>
    withSuffix(base, index + 2),
  );

  return [base, ...variants].filter(isPossibleTeamSlug);
}
