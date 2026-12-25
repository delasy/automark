import { type Signal, SignalKind } from "@huglead/db";

export interface StatedDetails {
  industry: string | null;
  location: string | null;
}

const HOME = /^Based in (.+)\.$/m;
const JOB_PLACE = / is hiring: .*\(([\p{Lu}\p{Lo}][^()/|*]+)\)\.$/u;
const INDUSTRY = /^(.+?), [^,]+ employees\b/;

export function statedDetails({
  companyName,
  kind,
  text,
}: Pick<Signal, "companyName" | "kind" | "text">): StatedDetails {
  const prefix = `${String(companyName)}: `;
  const company = text.split("\n").find((line) => line.startsWith(prefix));

  return {
    industry: INDUSTRY.exec(company?.slice(prefix.length) ?? "")?.[1] ?? null,
    location: (kind === SignalKind.hiring ? JOB_PLACE : HOME).exec(text)?.[1] ?? null,
  };
}
