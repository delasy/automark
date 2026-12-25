"use client";

import { useMessageStyle } from "../../../hooks/useMessageStyle";
import { LoadErrorRetry } from "../../LoadErrorRetry";
import type { ProductSection } from "../product/ProductSettingsPage";
import { MessagesSkeleton } from "./MessagesSkeleton";
import { MessageStyleForm } from "./MessageStyleForm";

type MessageStyleSettingsProps = Omit<ProductSection, "product">;

export function MessageStyleSettings({
  canManage,
  isLapsed,
  organizationId,
}: Readonly<MessageStyleSettingsProps>) {
  const { data: style, isPending, refetch } = useMessageStyle(organizationId);

  if (isPending) {
    return <MessagesSkeleton />;
  }

  if (style === undefined) {
    return <LoadErrorRetry message="We couldn't load this page." onRetry={() => void refetch()} />;
  }

  return (
    <MessageStyleForm
      canManage={canManage}
      isLapsed={isLapsed}
      organizationId={organizationId}
      style={style}
    />
  );
}
