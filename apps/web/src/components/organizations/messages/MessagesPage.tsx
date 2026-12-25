"use client";

import { ProductSettingsPage } from "../product/ProductSettingsPage";
import { MessagesSkeleton } from "./MessagesSkeleton";
import { MessageStyleSettings } from "./MessageStyleSettings";

export function MessagesPage() {
  return (
    <ProductSettingsPage skeleton={<MessagesSkeleton />} title="Messages">
      {(section) => <MessageStyleSettings {...section} />}
    </ProductSettingsPage>
  );
}
