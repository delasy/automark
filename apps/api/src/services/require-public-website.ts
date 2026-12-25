import { errors, httpStatus } from "@huglead/shared/constants";
import { HTTPException } from "hono/http-exception";
import { publicWebsite } from "../engine/profile/public-website.js";

const WEBSITE_REFUSALS = {
  not_found: errors.WEBSITE_NOT_FOUND,
  not_public: errors.WEBSITE_NOT_PUBLIC,
} as const;

export async function requirePublicWebsite(website: string, hasDescription: boolean): Promise<URL> {
  const checked = await publicWebsite(website, hasDescription);

  if (!checked.ok) {
    throw new HTTPException(httpStatus.BAD_REQUEST, { message: WEBSITE_REFUSALS[checked.refusal] });
  }

  return checked.url;
}
