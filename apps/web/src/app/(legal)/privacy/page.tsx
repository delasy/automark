import { routes } from "@automark/shared/constants";
import type { Metadata } from "next";
import { LegalDocument } from "../../../components/legal/LegalDocument";
import {
  PRIVACY_CONTENT,
  PRIVACY_LAST_UPDATED,
  PRIVACY_PAGE_DESCRIPTION,
  PRIVACY_PAGE_TITLE,
  PRIVACY_TITLE,
} from "../../../content/legal/privacy";
import { canonicalPageMetadata } from "../../../lib/site-url";

export const metadata: Metadata = {
  title: PRIVACY_PAGE_TITLE,
  description: PRIVACY_PAGE_DESCRIPTION,
  ...canonicalPageMetadata(routes.privacy),
};

export default function PrivacyPage() {
  return (
    <LegalDocument
      content={PRIVACY_CONTENT}
      lastUpdated={PRIVACY_LAST_UPDATED}
      title={PRIVACY_TITLE}
    />
  );
}
