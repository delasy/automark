import { routes } from "@huglead/shared/constants";
import type { Metadata } from "next";
import { LegalDocument } from "../../../components/legal/LegalDocument";
import {
  REFUNDS_CONTENT,
  REFUNDS_EYEBROW,
  REFUNDS_LAST_UPDATED,
  REFUNDS_PAGE_DESCRIPTION,
  REFUNDS_PAGE_TITLE,
  REFUNDS_TITLE,
} from "../../../content/legal/refunds";
import { canonicalPageMetadata } from "../../../lib/site-url";

export const metadata: Metadata = {
  title: REFUNDS_PAGE_TITLE,
  description: REFUNDS_PAGE_DESCRIPTION,
  ...canonicalPageMetadata(routes.refunds),
};

export default function RefundsPage() {
  return (
    <LegalDocument
      content={REFUNDS_CONTENT}
      eyebrow={REFUNDS_EYEBROW}
      lastUpdated={REFUNDS_LAST_UPDATED}
      title={REFUNDS_TITLE}
    />
  );
}
