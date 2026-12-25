"use client";

import { CheckCircleIcon } from "@heroicons/react/24/outline";
import { ErrorMessage, Text } from "@huglead/ui";
import type { SlugStatus } from "../../hooks/useSlugAvailability";

interface SlugAvailabilityHintProps {
  slug: string;
  status: SlugStatus;
}

export function SlugAvailabilityHint({ slug, status }: Readonly<SlugAvailabilityHintProps>) {
  const organizationUrl = `huglead.com/${slug}`;

  if (status.state === "idle") {
    return (
      <Text className="text-label/5 wrap-anywhere text-fg-muted">
        Your organization&apos;s URL: huglead.com/your-organization
      </Text>
    );
  }

  if (status.state === "checking") {
    return <Text className="text-label/5 text-fg-muted">Checking…</Text>;
  }

  if (status.state === "available") {
    return (
      <Text className="flex items-start gap-1.5 text-label/5 text-success">
        <CheckCircleIcon aria-hidden="true" className="mt-px size-4.25 shrink-0" />
        <span className="min-w-0 wrap-anywhere">{`${organizationUrl} is available`}</span>
      </Text>
    );
  }

  if (status.state === "invalid") {
    return (
      <ErrorMessage className="text-label/5" match>
        Use lowercase letters, numbers and single hyphens.
      </ErrorMessage>
    );
  }

  return (
    <ErrorMessage className="text-label/5 wrap-anywhere" match>
      {`${organizationUrl} is taken. Try another.`}
    </ErrorMessage>
  );
}
