import type { Product } from "@huglead/db";
import type { ProfileDraftDto } from "@huglead/shared/dtos";
import { previewConstants } from "../preview/constants.js";
import { profileConstants } from "./constants.js";
import { readSite } from "./read-site.js";
import { writeProfile } from "./write-profile.js";

export type ProfileDraft = Extract<ProfileDraftDto, { status: "written" }>["draft"];

export async function draftProfile(product: Product): Promise<ProfileDraft | null> {
  const pageText = await readSite(product, {
    scrapeMs: profileConstants.draftScrapeMs,
    throwsRefusedKey: true,
    timeoutMs: profileConstants.draftReadMs,
  });

  if (pageText === null && product.description === null) {
    return null;
  }

  const profile = await writeProfile(product, pageText, {
    ...previewConstants.profileRequest,
    isRewrite: true,
    sendsMaxPrice: true,
    timeoutMs: profileConstants.draftWriteMs,
  });

  if (profile === null || profile.description === "") {
    return null;
  }

  const { description, industry, keyFeatures, socialProof } = profile;
  return { description, fromWebsite: pageText !== null, industry, keyFeatures, socialProof };
}
