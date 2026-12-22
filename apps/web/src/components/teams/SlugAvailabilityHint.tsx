"use client";

import { ErrorMessage, MonoLabel, Text } from "@automark/ui";
import { CheckCircleIcon } from "@heroicons/react/24/outline";
import type { SlugStatus } from "../../hooks/useSlugAvailability";

interface SlugAvailabilityHintProps {
  slug: string;
  status: SlugStatus;
}

export function SlugAvailabilityHint({ slug, status }: Readonly<SlugAvailabilityHintProps>) {
  const teamUrl = <span className="font-mono">{`automark.example/${slug}`}</span>;

  if (status.state === "idle") {
    return (
      <Text className="text-xs text-fg-muted">
        Your team&apos;s URL: <span className="font-mono">automark.example/your-team</span>
      </Text>
    );
  }

  if (status.state === "checking") {
    return <MonoLabel className="text-xs text-fg-muted uppercase">checking…</MonoLabel>;
  }

  if (status.state === "available") {
    return (
      <Text className="flex items-start gap-1.5 text-xs/4 text-accent-ink">
        <CheckCircleIcon aria-hidden="true" className="mt-px size-3.5 shrink-0" />
        <span className="min-w-0">{teamUrl} is available</span>
      </Text>
    );
  }

  if (status.state === "invalid") {
    return <ErrorMessage match>Use lowercase letters, numbers and single hyphens.</ErrorMessage>;
  }

  return <ErrorMessage match>{teamUrl} is taken. Try another.</ErrorMessage>;
}
