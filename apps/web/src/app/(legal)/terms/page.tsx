import { routes } from "@automark/shared/constants";
import type { Metadata } from "next";
import { LegalDocument } from "../../../components/legal/LegalDocument";
import {
  TERMS_CONTENT,
  TERMS_LAST_UPDATED,
  TERMS_PAGE_DESCRIPTION,
  TERMS_PAGE_TITLE,
  TERMS_TITLE,
} from "../../../content/legal/terms";
import { canonicalPageMetadata } from "../../../lib/site-url";

export const metadata: Metadata = {
  title: TERMS_PAGE_TITLE,
  description: TERMS_PAGE_DESCRIPTION,
  ...canonicalPageMetadata(routes.terms),
};

export default function TermsPage() {
  return (
    <LegalDocument content={TERMS_CONTENT} lastUpdated={TERMS_LAST_UPDATED} title={TERMS_TITLE} />
  );
}
